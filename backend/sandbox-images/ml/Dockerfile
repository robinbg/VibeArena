FROM python:3.11-slim

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    OMP_NUM_THREADS=2 \
    OPENBLAS_NUM_THREADS=2 \
    MKL_NUM_THREADS=2

RUN apt-get update \
 && apt-get install -y --no-install-recommends libgomp1 \
 && rm -rf /var/lib/apt/lists/*

# Pinned for reproducibility. These four cover ~99% of "lightweight ML" work.
RUN pip install --no-cache-dir \
        numpy==1.26.4 \
        pandas==2.2.3 \
        scipy==1.13.1 \
        scikit-learn==1.5.1

WORKDIR /code
USER 65534:65534

CMD ["python", "/code/solution.py"]
