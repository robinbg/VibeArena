# Security Policy

## Reporting

Please report security issues privately to the maintainers instead of opening a
public issue.

Include:

- affected component
- reproduction steps
- impact
- suggested fix, if known

## Public Repository Policy

This repository should not contain:

- API keys, JWT secrets, database passwords, or production `.env` files
- production databases or backups
- hidden tests, private judge configs, benchmark baselines, or reference
  solutions for live contests
- red-team logs, validation state, candidate problem banks, or unreleased
  contest material
- production infrastructure credentials or host-specific deployment scripts

If any of the above is pushed publicly, rotate affected credentials first, then
purge the material from git history.
