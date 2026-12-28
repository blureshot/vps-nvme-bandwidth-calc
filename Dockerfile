FROM node:20-alpine
LABEL org.opencontainers.image.source="https://github.com/blureshot/vps-nvme-bandwidth-calc" \
      org.opencontainers.image.description="VPS calculator in Spanish and English: Mbps or req/s to TB per month, vCPU/RAM/NVMe sizing, latency estimates. Offline CLI." \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY package.json LICENSE ./
COPY bin ./bin
COPY src ./src
USER node
ENTRYPOINT ["node", "/app/bin/vps-calc.js"]
CMD ["--help"]
