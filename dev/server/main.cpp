// microCI Editor — minimal reference server for the embedded deployment mode.
//
// DEV/TEST TOOL ONLY: this binary is never shipped. It implements the API v1
// contract (docs/editor-api-v1.md) against a real file on disk so the editor
// can be exercised end to end, and so the microCI project has a concrete
// reference for what `microCI --editor` must implement. Zero dependencies:
// POSIX sockets + std::thread, C++17.
//
// Usage:
//   microci-editor-dev-server [--port N] [--config PATH] [--html PATH]
//                             [--token HEX] [--open]
//
//   --port N       listen port (default 10000, like `microCI --editor`)
//   --config PATH  the .microCI.yml to load and save (default ./.microCI.yml)
//   --html PATH    single-file editor to serve (default dist/editor.html)
//   --token HEX    session token (default: random 128-bit hex per run)
//   --open         try to open the browser with the bootstrap URL
//
// The served HTML gets a tiny <script> injected that sets the bootstrap
// fragment (`#mode=embedded&token=…`) when the URL has no fragment, so any
// plain visit boots the editor in embedded mode. The editor scrubs the token
// from the address bar immediately (see src/api/bootstrap.ts).

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <cctype>
#include <cerrno>
#include <csignal>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <fstream>
#include <iostream>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>

namespace {

// ---------------------------------------------------------------- utilities

constexpr uint64_t kFnvOffset = 14695981039346656037ULL;
constexpr uint64_t kFnvPrime = 1099511628211ULL;

// FNV-1a 64-bit hash of the file content. The revision is derived from the
// content, so edits made outside the editor (or outside the server) are
// detected without any extra bookkeeping.
std::string contentRevision(const std::string& content) {
  uint64_t hash = kFnvOffset;
  for (unsigned char c : content) {
    hash ^= c;
    hash *= kFnvPrime;
  }
  char hex[17];
  std::snprintf(hex, sizeof(hex), "%016llx", static_cast<unsigned long long>(hash));
  return std::string("W/\"") + hex + "\"";
}

bool readFile(const std::string& path, std::string& out) {
  std::ifstream in(path, std::ios::binary);
  if (!in) return false;
  std::ostringstream buffer;
  buffer << in.rdbuf();
  out = buffer.str();
  return true;
}

bool writeFile(const std::string& path, const std::string& content) {
  std::ofstream out(path, std::ios::binary | std::ios::trunc);
  if (!out) return false;
  out.write(content.data(), static_cast<std::streamsize>(content.size()));
  return static_cast<bool>(out);
}

// Atomic save: write to <path>.tmp then rename over the target.
bool writeFileAtomic(const std::string& path, const std::string& content) {
  if (!writeFile(path + ".tmp", content)) return false;
  return std::rename((path + ".tmp").c_str(), path.c_str()) == 0;
}

std::string nowIso8601() {
  const auto now = std::chrono::system_clock::now();
  const std::time_t t = std::chrono::system_clock::to_time_t(now);
  std::tm utc{};
  ::gmtime_r(&t, &utc);
  char buffer[32];
  std::strftime(buffer, sizeof(buffer), "%Y-%m-%dT%H:%M:%SZ", &utc);
  return buffer;
}

std::string randomTokenHex() {
  unsigned char bytes[16];
  std::ifstream urandom("/dev/urandom", std::ios::binary);
  if (urandom.read(reinterpret_cast<char*>(bytes), sizeof(bytes))) {
    std::ostringstream hex;
    hex << std::hex;
    for (unsigned char b : bytes) hex.width(2), hex.fill('0'), hex << static_cast<int>(b);
    return hex.str();
  }
  // Deterministic fallback (dev only): mix in the clock.
  const auto seed = static_cast<unsigned long>(
      std::chrono::steady_clock::now().time_since_epoch().count());
  std::ostringstream hex;
  hex << std::hex << seed;
  return hex.str();
}

// -------------------------------------------------------------- JSON helpers

// Escape a string as a JSON string value (without the surrounding quotes).
// Non-ASCII bytes are valid UTF-8 and pass through untouched.
std::string jsonEscape(const std::string& raw) {
  std::string out;
  out.reserve(raw.size() + 8);
  for (unsigned char c : raw) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\b': out += "\\b"; break;
      case '\f': out += "\\f"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char buffer[8];
          std::snprintf(buffer, sizeof(buffer), "\\u%04x", c);
          out += buffer;
        } else {
          out += static_cast<char>(c);
        }
    }
  }
  return out;
}

std::string jsonQuote(const std::string& raw) { return "\"" + jsonEscape(raw) + "\""; }

void appendUtf8(std::string& out, uint32_t codePoint) {
  if (codePoint < 0x80) {
    out += static_cast<char>(codePoint);
  } else if (codePoint < 0x800) {
    out += static_cast<char>(0xC0 | (codePoint >> 6));
    out += static_cast<char>(0x80 | (codePoint & 0x3F));
  } else if (codePoint < 0x10000) {
    out += static_cast<char>(0xE0 | (codePoint >> 12));
    out += static_cast<char>(0x80 | ((codePoint >> 6) & 0x3F));
    out += static_cast<char>(0x80 | (codePoint & 0x3F));
  } else {
    out += static_cast<char>(0xF0 | (codePoint >> 18));
    out += static_cast<char>(0x80 | ((codePoint >> 12) & 0x3F));
    out += static_cast<char>(0x80 | ((codePoint >> 6) & 0x3F));
    out += static_cast<char>(0x80 | (codePoint & 0x3F));
  }
}

int hexDigitValue(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

bool parseHex4(const std::string& s, size_t at, uint32_t& out) {
  if (at + 4 > s.size()) return false;
  uint32_t value = 0;
  for (size_t i = 0; i < 4; ++i) {
    const int digit = hexDigitValue(s[at + i]);
    if (digit < 0) return false;
    value = value * 16 + static_cast<uint32_t>(digit);
  }
  out = value;
  return true;
}

// Minimal JSON object reader: extracts the string value of a top-level key.
// Enough for `{"source": "..."}` request bodies — no general parser needed.
bool extractJsonString(const std::string& body, const std::string& key, std::string& out) {
  const std::string needle = "\"" + key + "\"";
  size_t pos = body.find(needle);
  if (pos == std::string::npos) return false;
  pos = body.find(':', pos + needle.size());
  if (pos == std::string::npos) return false;
  ++pos;
  while (pos < body.size() && std::isspace(static_cast<unsigned char>(body[pos]))) ++pos;
  if (pos >= body.size() || body[pos] != '"') return false;
  ++pos;

  std::string result;
  while (pos < body.size()) {
    const char c = body[pos++];
    if (c == '"') {
      out = result;
      return true;
    }
    if (c != '\\') {
      result += c;
      continue;
    }
    if (pos >= body.size()) return false;
    const char escape = body[pos++];
    switch (escape) {
      case '"': result += '"'; break;
      case '\\': result += '\\'; break;
      case '/': result += '/'; break;
      case 'b': result += '\b'; break;
      case 'f': result += '\f'; break;
      case 'n': result += '\n'; break;
      case 'r': result += '\r'; break;
      case 't': result += '\t'; break;
      case 'u': {
        uint32_t codePoint = 0;
        if (!parseHex4(body, pos, codePoint)) return false;
        pos += 4;
        // Combine surrogate pairs into a single code point.
        if (codePoint >= 0xD800 && codePoint <= 0xDBFF && pos + 6 <= body.size() &&
            body[pos] == '\\' && body[pos + 1] == 'u') {
          uint32_t low = 0;
          if (parseHex4(body, pos + 2, low) && low >= 0xDC00 && low <= 0xDFFF) {
            codePoint = 0x10000 + ((codePoint - 0xD800) << 10) + (low - 0xDC00);
            pos += 6;
          }
        }
        appendUtf8(result, codePoint);
        break;
      }
      default: return false;
    }
  }
  return false;
}

// ------------------------------------------------------------- HTTP plumbing

struct Request {
  std::string method;
  std::string target;
  std::unordered_map<std::string, std::string> headers;  // lower-cased names
  std::string body;
};

std::string header(const Request& request, const std::string& name) {
  auto it = request.headers.find(name);
  return it == request.headers.end() ? std::string() : it->second;
}

std::string statusText(int status) {
  switch (status) {
    case 200: return "OK";
    case 401: return "Unauthorized";
    case 404: return "Not Found";
    case 412: return "Precondition Failed";
    case 422: return "Unprocessable Entity";
    case 428: return "Precondition Required";
    case 500: return "Internal Server Error";
    default: return "OK";
  }
}

void sendResponse(int fd, int status, const std::string& contentType,
                  const std::string& body, const std::string& extraHeaders = {}) {
  std::ostringstream out;
  out << "HTTP/1.1 " << status << " " << statusText(status) << "\r\n"
      << "Content-Type: " << contentType << "\r\n"
      << "Content-Length: " << body.size() << "\r\n"
      << "Connection: close\r\n";
  if (!extraHeaders.empty()) out << extraHeaders;
  out << "\r\n" << body;
  const std::string message = out.str();
  size_t sent = 0;
  while (sent < message.size()) {
    const ssize_t written = ::send(fd, message.data() + sent, message.size() - sent, MSG_NOSIGNAL);
    if (written <= 0) break;
    sent += static_cast<size_t>(written);
  }
}

void sendJson(int fd, int status, const std::string& body,
              const std::string& extraHeaders = {}) {
  sendResponse(fd, status, "application/json; charset=utf-8", body, extraHeaders);
}

void sendJsonError(int fd, int status, const std::string& code,
                   const std::string& message, const std::string& details = {}) {
  std::string body = "{\"error\":{\"code\":\"" + jsonEscape(code) +
                     "\",\"message\":\"" + jsonEscape(message) + "\"";
  if (!details.empty()) body += ",\"details\":" + details;
  body += "}}";
  sendJson(fd, status, body);
}

bool readRequest(int fd, Request& request) {
  std::string buffer;
  char chunk[8192];
  // Read until the header terminator.
  size_t headerEnd = std::string::npos;
  while (headerEnd == std::string::npos) {
    const ssize_t received = ::recv(fd, chunk, sizeof(chunk), 0);
    if (received <= 0) return false;
    buffer.append(chunk, static_cast<size_t>(received));
    headerEnd = buffer.find("\r\n\r\n");
    if (buffer.size() > 65536) return false;  // headers too large
  }

  // Request line.
  const std::string head = buffer.substr(0, headerEnd);
  std::istringstream lines(head);
  std::string line;
  if (!std::getline(lines, line)) return false;
  if (!line.empty() && line.back() == '\r') line.pop_back();
  {
    std::istringstream requestLine(line);
    std::string version;
    if (!(requestLine >> request.method >> request.target >> version)) return false;
  }
  // Headers (lower-cased names).
  while (std::getline(lines, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line.empty()) continue;
    const size_t colon = line.find(':');
    if (colon == std::string::npos) continue;
    std::string name = line.substr(0, colon);
    std::string value = line.substr(colon + 1);
    while (!value.empty() && (value.front() == ' ' || value.front() == '\t')) value.erase(value.begin());
    while (!value.empty() && (value.back() == ' ' || value.back() == '\t')) value.pop_back();
    for (char& c : name) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    request.headers[name] = value;
  }

  // Body, if any.
  size_t contentLength = 0;
  try {
    const std::string length = header(request, "content-length");
    contentLength = length.empty() ? 0 : static_cast<size_t>(std::stoul(length));
  } catch (...) {
    return false;
  }
  request.body = buffer.substr(headerEnd + 4);
  while (request.body.size() < contentLength) {
    const ssize_t received = ::recv(fd, chunk, sizeof(chunk), 0);
    if (received <= 0) break;
    request.body.append(chunk, static_cast<size_t>(received));
  }
  return true;
}

// -------------------------------------------------------------- app state

struct ServerConfig {
  std::string port = "10000";
  std::string configPath = ".microCI.yml";
  std::string htmlPath = "dist/editor.html";
  std::string token;
  bool open = false;
};

struct AppState {
  ServerConfig options;
  std::string html;               // editor HTML with the bootstrap script injected
  std::string filename;           // basename of the config file
  std::string path;               // config path as given
  std::mutex mutex;               // serializes file read-modify-write cycles
};

std::string basenameOf(const std::string& path) {
  const size_t slash = path.find_last_of('/');
  return slash == std::string::npos ? path : path.substr(slash + 1);
}

std::string injectBootstrapScript(const std::string& html, const std::string& token) {
  const std::string script =
      "<script>if(!location.hash)location.hash=\"mode=embedded&token=" + token +
      "\";</script>";
  const size_t headClose = html.find("</head>");
  if (headClose != std::string::npos) {
    return html.substr(0, headClose) + script + html.substr(headClose);
  }
  return script + html;
}

std::string sessionJson() {
  return "{\"user\":{\"name\":\"microci\"},"
         "\"capabilities\":{\"canSave\":true,\"canValidate\":true,\"readOnly\":false}}";
}

// GET /api/v1/config — serve the file as it is on disk right now.
void handleGetConfig(AppState& state, int fd) {
  std::lock_guard<std::mutex> lock(state.mutex);
  std::string source;
  if (!readFile(state.path, source)) {
    sendJsonError(fd, 500, "unavailable", "Could not read the configuration file.");
    return;
  }
  const std::string revision = contentRevision(source);
  std::string body = "{\"filename\":" + jsonQuote(state.filename) + ",\"path\":" +
                     jsonQuote(state.path) + ",\"source\":" + jsonQuote(source) +
                     ",\"revision\":" + jsonQuote(revision) + "}";
  sendJson(fd, 200, body, "ETag: " + revision + "\r\n");
}

// PUT /api/v1/config — optimistic-concurrency save back to the same file.
void handlePutConfig(AppState& state, const Request& request, int fd) {
  const std::string ifMatch = header(request, "if-match");
  if (ifMatch.empty() || ifMatch == "*") {
    sendJsonError(fd, 428, "precondition_required",
                  "Saves must send If-Match with the last known revision.");
    return;
  }

  std::string submitted;
  if (!extractJsonString(request.body, "source", submitted)) {
    sendJsonError(fd, 422, "invalid_source", "The request body must include a source string.");
    return;
  }

  std::lock_guard<std::mutex> lock(state.mutex);
  std::string current;
  if (!readFile(state.path, current)) {
    sendJsonError(fd, 500, "unavailable", "Could not read the configuration file.");
    return;
  }
  const std::string currentRevision = contentRevision(current);
  if (ifMatch != currentRevision) {
    std::string details = "{\"serverRevision\":" + jsonQuote(currentRevision) +
                          ",\"serverSource\":" + jsonQuote(current) + "}";
    sendJsonError(fd, 412, "revision_conflict", "The configuration changed on the server.",
                  details);
    return;
  }

  const bool unchanged = submitted == current;
  if (!unchanged) {
    // Keep the previous content as a backup, then swap atomically.
    writeFile(state.path + ".bak", current);
    if (!writeFileAtomic(state.path, submitted)) {
      sendJsonError(fd, 500, "unavailable", "Could not write the configuration file.");
      return;
    }
  }
  const std::string revision = contentRevision(submitted);
  std::string body = "{\"revision\":" + jsonQuote(revision) + "," +
                     (unchanged ? "" : "\"backup\":" + jsonQuote(state.path + ".bak") + ",") +
                     "\"savedAt\":" + jsonQuote(nowIso8601()) + ",\"unchanged\":" +
                     (unchanged ? "true" : "false") + "}";
  sendJson(fd, 200, body, "ETag: " + revision + "\r\n");
}

void handleApi(AppState& state, const Request& request, int fd) {
  if (header(request, "x-microci-token") != state.options.token) {
    sendJsonError(fd, 401, "unauthorized", "Missing or invalid session token.");
    return;
  }
  const std::string& method = request.method;
  const std::string& target = request.target;

  if (method == "GET" && target == "/api/v1/session") {
    sendJson(fd, 200, sessionJson());
    return;
  }
  if (method == "GET" && target == "/api/v1/config") {
    handleGetConfig(state, fd);
    return;
  }
  if (method == "PUT" && target == "/api/v1/config") {
    handlePutConfig(state, request, fd);
    return;
  }
  if (method == "POST" && target == "/api/v1/validate") {
    // The editor validates the pipeline client side (schema + syntax); the
    // reference server accepts everything. A real host may add schema checks.
    sendJson(fd, 200, "{\"ok\":true,\"errors\":[],\"warnings\":[]}");
    return;
  }
  sendJsonError(fd, 404, "not_found", "No route for " + method + " " + target + ".");
}

void handleConnection(AppState& state, int fd) {
  Request request;
  if (!readRequest(fd, request)) {
    ::close(fd);
    return;
  }

  if (request.target.rfind("/api/v1", 0) == 0) {
    handleApi(state, request, fd);
  } else if (request.method == "GET" &&
             (request.target == "/" || request.target == "/index.html" ||
              request.target == "/editor.html")) {
    sendResponse(fd, 200, "text/html; charset=utf-8", state.html);
  } else if (request.method == "GET" && request.target == "/stop") {
    sendResponse(fd, 200, "text/html; charset=utf-8",
                 "<h1>microCI Editor</h1><p>Goodbye!</p>");
    ::close(fd);
    std::exit(0);  // mirrors `microCI --editor`: /stop shuts the server down
  } else {
    sendJsonError(fd, 404, "not_found", "No route for " + request.method + " " +
                                            request.target + ".");
  }
  ::close(fd);
}

bool parseArgs(int argc, char** argv, ServerConfig& out) {
  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    auto next = [&](const char* name) -> bool {
      if (i + 1 >= argc) {
        std::cerr << "Missing value for " << name << "\n";
        return false;
      }
      ++i;
      return true;
    };
    if (arg == "--port" && next("--port")) {
      out.port = argv[i];
    } else if (arg == "--config" && next("--config")) {
      out.configPath = argv[i];
    } else if (arg == "--html" && next("--html")) {
      out.htmlPath = argv[i];
    } else if (arg == "--token" && next("--token")) {
      out.token = argv[i];
    } else if (arg == "--open") {
      out.open = true;
    } else if (arg == "--help" || arg == "-h") {
      std::cout << "Usage: microci-editor-dev-server [--port N] [--config PATH]\n"
                   "                                 [--html PATH] [--token HEX] [--open]\n";
      return false;
    } else {
      std::cerr << "Unknown argument: " << arg << "\n";
      return false;
    }
  }
  return true;
}

}  // namespace

int main(int argc, char** argv) {
  std::signal(SIGPIPE, SIG_IGN);

  ServerConfig options;
  if (!parseArgs(argc, argv, options)) return 1;
  if (options.token.empty()) options.token = randomTokenHex();

  AppState state;
  state.options = options;
  state.path = options.configPath;
  state.filename = basenameOf(options.configPath);

  if (!readFile(options.htmlPath, state.html)) {
    std::cerr << "Cannot read the editor HTML at " << options.htmlPath
              << " — run `make dist` first.\n";
    return 1;
  }
  state.html = injectBootstrapScript(state.html, options.token);

  std::string probe;
  if (!readFile(options.configPath, probe)) {
    std::cerr << "Cannot read the configuration file at " << options.configPath << "\n";
    return 1;
  }

  const int listenFd = ::socket(AF_INET, SOCK_STREAM, 0);
  if (listenFd < 0) {
    std::perror("socket");
    return 1;
  }
  const int reuse = 1;
  ::setsockopt(listenFd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
  sockaddr_in address{};
  address.sin_family = AF_INET;
  address.sin_port = htons(static_cast<uint16_t>(std::stoul(options.port)));
  ::inet_pton(AF_INET, "127.0.0.1", &address.sin_addr);  // loopback only, like microCI
  if (::bind(listenFd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) != 0) {
    std::perror("bind (is the port in use?)");
    ::close(listenFd);
    return 1;
  }
  if (::listen(listenFd, 16) != 0) {
    std::perror("listen");
    ::close(listenFd);
    return 1;
  }

  const std::string url = "http://127.0.0.1:" + options.port + "/";
  std::cout << "microCI Editor — dev reference server\n"
            << "  editor: " << url << "\n"
            << "  config: " << state.path << "\n"
            << "  token:  " << options.token << "\n"
            << "  stop:   " << url << "stop  (or Ctrl-C)\n";
  std::cout.flush();
  if (options.open) {
    const std::string command = "xdg-open '" + url + "' >/dev/null 2>&1 &";
    if (std::system(command.c_str()) != 0) {
      // Best effort only — the URL above always works.
    }
  }

  while (true) {
    const int connectionFd = ::accept(listenFd, nullptr, nullptr);
    if (connectionFd < 0) {
      if (errno == EINTR) continue;
      std::perror("accept");
      break;
    }
    std::thread(handleConnection, std::ref(state), connectionFd).detach();
  }
  ::close(listenFd);
  return 0;
}