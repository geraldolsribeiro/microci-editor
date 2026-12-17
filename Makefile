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

.PHONY: help install run test test-watch typecheck check build dist preview lint lint-fix verify compile-schema e2e clean distclean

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

clean: ## Remove the dist/ output
	rm -rf dist

distclean: clean ## Remove build output and node_modules
	rm -rf dist node_modules
