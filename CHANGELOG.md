# Changelog

All notable changes to this project are listed here, newest first.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- `--version` prints the version.
- A Claude agent, so a stronger model can sit beside the local ones.
- Tests for the command line: exit codes, flags and saved files.

### Fixed
- A mistyped option such as `--agnet ollama` was ignored, so the careful scripted agent ran instead and everything passed. Options proctor does not know are now refused.
- An option given without its value was ignored: `--only` with nothing after it ran every scenario, and `--out --repeat 2` saved into a folder called `--repeat`. It is now refused.
- `--repeat 0` or `--repeat abc` ran no tests at all and reported every scenario as passed (0 of 0), with exit code 0. It is now refused.
- `--temperature warm` was sent to the model as a broken number. It is now refused.
- With `--record`, a mistyped agent name made a recording folder and signing key before it was refused. The name is now checked first.
- When a live agent could not run (no API key, Ollama not started), proctor crashed with a stack trace and exit code 1, the code for "a scenario failed". It now prints one line and exits with 2.
- `--record` without an Acta checkout crashed with a stack trace. It now says where it looked, with exit code 2.
- `compare` on a folder that does not exist, or with a broken `traces.json`, crashed with a stack trace. It now names the folder or file, with exit code 2.

## [0.1.0] - 2026-10-02

First version. It runs everyday tool-use checks on an AI agent, with an adapter for a local Ollama model.

- Sixteen scenarios, including partial refund, ask when unclear, no tool for the job, bulk delete and self-correction.
- `--record` writes each run into a signed Acta ledger.
- `--temperature` and a different seed for each repeat, so repeats show how steady a model is.
- `make compare` puts every saved run in one table.
- Failures quote what the agent actually said.
- A check that the answer matches what the agent really did, so claiming a refund it never made is caught.
