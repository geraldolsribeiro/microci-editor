# MicroCI Editor — developer workflow
#
# Usage:
#   make            show available targets
#   make run        start the Vite dev server
#   make test       run the test suite once
#   make dist       produce the production bundle in dist/

SHELL := /bin/bash
.DEFAULT_GOAL := help
MAKEFLAGS += --warn-undefined-variables
MAKEFLAGS += --no-builtin-rules

.DELETE_ON_ERROR:

.PHONY: help install run test test-watch typecheck check build dist preview lint lint-fix verify compile-schema e2e clean distclean dev-server-build dev-server dev-server-test

# Dev reference server (see dev/server/README.md): a minimal C++17
# implementation of docs/editor-api-v1.md used to develop and verify the
# embedded deployment mode. Never shipped in the artifact.
DEV_SERVER_BIN := dev/server/build/microci-editor-dev-server
DEV_SERVER_CONFIG := dev/server/scratch.microCI.yml
PORT ?= 10000

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## Install npm dependencies
	npm ci

run: ## Start the Vite dev server (http://localhost:5173)
	npm run dev

test: ## Run the test suite once (Vitest)
	npm test

test-watch: ## Run the test suite in watch mode
	npm run test:watch

e2e: ## Run Playwright end-to-end smoke tests
	npm run e2e

typecheck: ## Type-check without emitting (tsc --noEmit)
	npm run typecheck

check: typecheck lint test ## Type-check, lint and run tests

build: ## Production build into dist/ (type-checks first)
	npm run build

dist: build ## Alias for build (production bundle in dist/)

preview: build ## Serve the production bundle locally
	npx vite preview

lint: ## Lint the codebase (ESLint + typescript-eslint)
	npm run lint

lint-fix: ## Lint and apply autofixes
	npm run lint -- --fix

compile-schema: ## Regenerate the precompiled pipeline schema validator
	npm run compile-schema

verify: ## Verify the single-file artifact (dist/ contains exactly editor.html)
	npm run verify:artifact

dev-server-build: ## Build the dev reference server (dev/server/main.cpp)
	mkdir -p dev/server/build
	g++ -std=c++17 -Wall -Wextra -O2 -pthread -o $(DEV_SERVER_BIN) dev/server/main.cpp

dev-server: dev-server-build ## Run the dev reference server (PORT=… to change the port)
	@test -f dist/editor.html || { echo "dist/editor.html missing — run 'make dist' first"; exit 1; }
	@test -f $(DEV_SERVER_CONFIG) || cp src/samples/microci.yml $(DEV_SERVER_CONFIG)
	$(DEV_SERVER_BIN) --port $(PORT) --config $(DEV_SERVER_CONFIG) --html dist/editor.html

dev-server-test: dev-server-build ## Run the e2e suite against the dev reference server (needs `make dist`)
	npx playwright test e2e/dev-server.spec.ts

clean: ## Remove the dist/ output
	rm -rf dist

distclean: clean ## Remove build output, node_modules and the dev server build
	rm -rf dist node_modules dev/server/build
