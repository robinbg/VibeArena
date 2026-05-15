# vibearena/sandbox:latest — multi-language judge image
#
# Tier 1 (always installed): python3.11, pypy3, gcc/g++, openjdk-17,
#                            node 20 + tsx, rustc/cargo, golang, fpc.
# Tier 2 (--build-arg INCLUDE_MOONBIT=1):  Moonbit (`moon`).
# Tier 3 — Cangjie (set INCLUDE_CANGJIE=0 for a smaller image).
#
# SDK is downloaded at build time (see ``CANGJIE_URLS``) unless you add an
# optional line to this Dockerfile:
#     COPY cangjie-sdk-linux-x64.tar.gz /tmp/cangjie/cangjie-sdk-linux-x64.tar.gz
#
# Build (MoonBit + Cangjie enabled by default):
#   docker build -t vibearena/sandbox:latest backend/sandbox-images/multi
#
# Slim (tier 1 only):
#   docker build -t vibearena/sandbox:latest \
#        --build-arg INCLUDE_MOONBIT=0 --build-arg INCLUDE_CANGJIE=0 \
#        backend/sandbox-images/multi
#
# At judge-time the image is launched with --network none / --read-only
# / --user 65534:65534, so we install everything system-wide as root and
# then chmod -R a+rX so the unprivileged uid can read it.

FROM debian:bookworm-slim

ARG DEBIAN_FRONTEND=noninteractive
ARG INCLUDE_MOONBIT=1
ARG INCLUDE_CANGJIE=1

# Use a fast apt mirror; this can be swapped via build-arg
# `--build-arg APT_SOURCES=https://yourmirror/...` if you ship a sources.list.
COPY sources.list /etc/apt/sources.list

# ---------------------------------------------------------------------------
# Tier 1
# ---------------------------------------------------------------------------

RUN set -eux \
 && apt-get update \
 && apt-get install -y --no-install-recommends \
        ca-certificates curl xz-utils tar gnupg \
        python3 python3-pip pypy3 \
        gcc g++ make \
        openjdk-17-jdk-headless \
        fpc \
        golang-go \
        rustc cargo \
 && ln -sf /usr/bin/python3 /usr/local/bin/python \
 && rm -rf /var/lib/apt/lists/*

# Node 20 — the apt build is too old for tsx.
RUN set -eux \
 && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g --no-audit --no-fund tsx@4 typescript@5 \
 && npm cache clean --force

# ---------------------------------------------------------------------------
# Tier 2 — Moonbit (set INCLUDE_MOONBIT=0 to skip e.g. air‑gapped builds).
# ---------------------------------------------------------------------------

ENV MOON_HOME=/opt/moon
ENV PATH=/opt/moon/bin:${PATH}

RUN set -eux; \
    if [ "$INCLUDE_MOONBIT" = "1" ]; then \
        mkdir -p /opt/moon; \
        curl -fsSL https://cli.moonbitlang.com/install/unix.sh -o /tmp/moon.sh; \
        MOON_HOME=/opt/moon SHELL=/bin/bash bash /tmp/moon.sh; \
        rm -f /tmp/moon.sh; \
        chmod -R a+rX /opt/moon; \
        /opt/moon/bin/moon version; \
    fi

# ---------------------------------------------------------------------------
# Tier 3 — Cangjie (set INCLUDE_CANGJIE=0 for a slimmer image)
#
# Priority:
#   1. If ``/tmp/cangjie/cangjie-sdk-linux-x64.tar.gz`` exists (see optional COPY above), use it.
#   2. Otherwise try every URL in ``CANGJIE_URLS`` (space-separated).
#   Set ``CANGJIE_SHA256`` to verify after download; empty skips checksum.
#
ARG CANGJIE_URLS="\
https://cangjie-lang.cn/v1/files/downLoad?fileName=cangjie-sdk-linux-x64-1.1.0-beta.23.tar.gz \
https://cangjie-lang.cn/v1/files/auth/downLoad?nsId=142267&fileName=cangjie-sdk-linux-x64-1.0.0.tar.gz&objectKey=68637fc53bcda926055851db \
"
ARG CANGJIE_SHA256=
COPY README.md /tmp/cangjie/README.md

ENV CANGJIE_HOME=/opt/cangjie
ENV PATH=/opt/cangjie/bin:/opt/cangjie/tools/bin:${PATH}
ENV LD_LIBRARY_PATH=/opt/cangjie/runtime/lib/linux_x86_64_llvm:/opt/cangjie/lib/linux_x86_64_llvm:/opt/cangjie/tools/lib:${LD_LIBRARY_PATH:-}
ENV CANGJIE_PATH=/opt/cangjie/modules:/opt/cangjie/lib

RUN set -eux; \
    if [ "$INCLUDE_CANGJIE" = "1" ]; then \
        apt-get update && apt-get install -y --no-install-recommends \
            libssl3 libstdc++6 \
        && rm -rf /var/lib/apt/lists/*; \
        rm -rf /opt/cangjie /tmp/cj-ex; \
        mkdir -p /opt/cangjie /tmp/cangjie /tmp/cj-ex; \
        if [ -f /tmp/cangjie/cangjie-sdk-linux-x64.tar.gz ]; then \
            echo "[cangjie] using staged tarball"; \
        else \
            got=0; \
            for URL in $CANGJIE_URLS; do \
                echo "[cangjie] trying $URL"; \
                if curl -fsSL --retry 4 --retry-delay 3 -m 600 \
                    -o /tmp/cangjie/cangjie-sdk-linux-x64.tar.gz "$URL"; then \
                    got=1; break; \
                fi; \
            done; \
            if [ "$got" != "1" ]; then echo "[cangjie] all download URLs failed"; exit 1; fi; \
        fi; \
        if [ -n "$CANGJIE_SHA256" ]; then \
            echo "$CANGJIE_SHA256  /tmp/cangjie/cangjie-sdk-linux-x64.tar.gz" | sha256sum -c - ; \
        fi; \
        tar -xzf /tmp/cangjie/cangjie-sdk-linux-x64.tar.gz -C /tmp/cj-ex; \
        if [ -d /tmp/cj-ex/cangjie ]; then cp -a /tmp/cj-ex/cangjie/. /opt/cangjie/; \
        else cp -a /tmp/cj-ex/. /opt/cangjie/; fi; \
        chmod -R a+rX /opt/cangjie; \
        rm -rf /tmp/cj-ex /tmp/cangjie; \
        /opt/cangjie/bin/cjc -v; \
    else \
        rm -rf /tmp/cangjie /tmp/cj-ex; \
    fi

# ---------------------------------------------------------------------------
# Sandbox runtime expectations
# ---------------------------------------------------------------------------
#
# At runtime the launcher:
#   * mounts the user's source dir at /code (rw for compile, ro for run)
#   * runs as uid 65534:65534 (nobody)
#   * disables network and gives /tmp as a small tmpfs
#
# We don't set USER here because the launcher passes --user explicitly.

WORKDIR /code

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    NODE_NO_WARNINGS=1 \
    GOCACHE=/tmp/.cache/go-build \
    GOPATH=/tmp/.cache/go \
    XDG_CACHE_HOME=/tmp/.cache \
    HOME=/tmp

LABEL org.vibearena.image=sandbox \
      org.vibearena.tier1="python,pypy,cpp,c,java,javascript,typescript,rust,go,pascal" \
      org.vibearena.tier2="moonbit" \
      org.vibearena.tier3="cangjie"
