vibearena/sandbox:latest
==========================

Multi-language judge image. **MoonBit and Cangjie are enabled by default**
(`INCLUDE_MOONBIT=1`, `INCLUDE_CANGJIE=1`). Tier 1 compilers are always
installed.

Full build (~2.8–3.5 GB depending on Moon/Cangjie layers):

    docker build -t vibearena/sandbox:latest backend/sandbox-images/multi

Slim image (no Moon / no Cangjie — not all 12 languages in the UI will work):

    docker build -t vibearena/sandbox:latest \
         --build-arg INCLUDE_MOONBIT=0 --build-arg INCLUDE_CANGJIE=0 \
         backend/sandbox-images/multi

Cangjie SDK is downloaded at build time. The Dockerfile tries several URLs in
``CANGJIE_URLS`` (space-separated). To pin SHA-256, pass ``--build-arg
CANGJIE_SHA256=...``. To bundle offline, add before the Cangjie ``RUN`` block::

    COPY cangjie-sdk-linux-x64.tar.gz /tmp/cangjie/cangjie-sdk-linux-x64.tar.gz

If the tarball extracts with a top-level ``cangjie/`` directory, the ``RUN``
script normalises it under ``/opt/cangjie``.

After a build, smoke-test all toolchains:

    docker run --rm vibearena/sandbox:latest sh -c '
      python3 --version
      pypy3 --version | head -1
      g++ --version | head -1
      java -version 2>&1 | head -1
      node --version
      tsx --version | head -1
      rustc --version
      go version
      fpc -h | head -1
      moon version | head -1
      cjc -v | head -1
    '

Pointing the backend at the new image
-------------------------------------

The judge picks its image up from the SANDBOX_IMAGE environment variable
(see `backend/.env`). After the first successful build, set:

    SANDBOX_IMAGE=vibearena/sandbox:latest

The ML-classification problems still use a separate image
(`vibearena/ml-sandbox:latest`) overridden per-problem.
