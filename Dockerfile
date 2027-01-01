# Builds blood-gateway from source, for linux/amd64 and linux/arm64. docs/docker.md says how to use it.

# AlmaLinux 8 has glibc 2.28, and a program needs at least the glibc it was built with. The image that
# runs has a newer one.
FROM almalinux:8@sha256:768bedc30fe0a536adb0a65d2eddb7caad364e514fbddd0ae9e026975f590342 AS build
SHELL ["/bin/bash", "-euo", "pipefail", "-c"]
RUN dnf install -y -q binutils clang git-core lld && dnf clean all

ENV BLOOD_VERSION=0.0.30
RUN case "$(uname -m)" in \
      x86_64) platform=linux-x86_64 sum=634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab ;; \
      aarch64) platform=linux-arm64 sum=db755c912a1de54152ba1cb7bebcc0cf7266356416df4f29e650df3bae96a387 ;; \
      *) echo "Blood has no compiler for $(uname -m)" >&2; exit 1 ;; \
    esac; \
    curl -fsSL --retry 3 -o /tmp/blood.tar.gz "https://github.com/anomalyco/blood/releases/download/v$BLOOD_VERSION/blood-$BLOOD_VERSION-$platform.tar.gz"; \
    echo "$sum  /tmp/blood.tar.gz" | sha256sum -c; \
    mkdir /opt/blood; \
    tar -xzf /tmp/blood.tar.gz -C /opt/blood; \
    rm /tmp/blood.tar.gz

# Blood would build for the processor of this machine. "generic" also runs on a Raspberry Pi 4 and on
# Intel processors without AVX2. Red Hat's clang needs to be asked for a position independent program.
ENV PATH=/opt/blood:$PATH BLOOD_CPU=generic BLOOD_CC=/opt/cc/clang
RUN mkdir /opt/cc; \
    printf '#!/bin/sh\nexec /usr/bin/clang --start-no-unused-arguments -fPIE -pie --end-no-unused-arguments "$@"\n' > /opt/cc/clang; \
    chmod +x /opt/cc/clang

WORKDIR /build
COPY package.blood package.lock ./
RUN blood pkg fetch
COPY . .
RUN blood build && ./blood_gateway version

# What the final image gets, with the owners and modes it needs there.
RUN install -D -m 755 blood_gateway /out/usr/local/bin/blood-gateway; \
    ln -s blood-gateway /out/usr/local/bin/blood_gateway; \
    install -D -m 644 -t /out/usr/share/doc/blood-gateway LICENSE tools/licenses/*; \
    install -d -m 700 -o 65532 -g 65532 /out/data

# Debian's glibc and CA certificates, a user without rights, and busybox: Coolify's terminal needs a
# shell, and the health check needs wget.
FROM gcr.io/distroless/base-nossl-debian13:debug-nonroot@sha256:139f1be87a8abe5365ea89793e5cddceb231c90b6688a97591ee4e6d3a555902
LABEL org.opencontainers.image.source=https://github.com/bharathvaj-ganesan/blood-gateway \
      org.opencontainers.image.description="A self-hosted AI gateway for OpenAI, Anthropic, Gemini and compatible providers" \
      org.opencontainers.image.licenses=MIT
COPY --from=build /out/ /
ENV GATEWAY_ADDR=0.0.0.0:8080 GATEWAY_DB=/data/blood-gateway.db
WORKDIR /data
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=1s \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health"]
ENTRYPOINT ["blood-gateway"]
CMD ["serve"]
