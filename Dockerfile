# Every backend image comes from this file, pick one with --target cpp | rust | flask.
# The engine is compiled once and goes into both images that run it.

FROM ubuntu:26.04 AS engine-build
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential cmake libboost-dev libboost-json-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY core/CMakeLists.txt ./
COPY core/src ./src
# few jobs, Boost needs a lot of memory per file
ARG BUILD_JOBS=2
RUN cmake -S . -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build --parallel "$BUILD_JOBS"

FROM rust:1-slim-bookworm AS rust-build
WORKDIR /src
COPY server/Cargo.toml server/Cargo.lock ./
COPY server/src ./src
RUN cargo build --release --locked

# same Ubuntu as the engine build, so the engine finds its libraries
FROM ubuntu:26.04 AS engine-runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libstdc++6 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=engine-build /src/build/WinterHacks /app/WinterHacks
# stop the build when a library is missing
RUN ! ldd /app/WinterHacks | grep "not found"
USER 10001

FROM engine-runtime AS cpp
EXPOSE 6050
CMD ["/app/WinterHacks"]

# the multiplayer server starts one engine per session, inside its own container
FROM engine-runtime AS rust
COPY --from=rust-build /src/target/release/server /app/server
ENV ENGINE_BIN=/app/WinterHacks
EXPOSE 7080
CMD ["/app/server"]

FROM python:3.12-slim AS flask
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt gunicorn==27.0.1
COPY backend ./backend
USER 10001
EXPOSE 6051
# one worker: the simulation routes keep their sessions in memory
CMD ["gunicorn", "--bind", "0.0.0.0:6051", "--workers", "1", "--threads", "8", "--worker-tmp-dir", "/dev/shm", "--no-control-socket", "backend.__main__:app"]
