FROM node:24-bookworm-slim
WORKDIR /opt/buttonplus
COPY studio/package.json studio/package-lock.json ./studio/
COPY studio/vendor/parseuri-compat ./studio/vendor/parseuri-compat
RUN cd studio && npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY studio/ ./studio/
COPY server.cjs home-assistant.cjs ./
EXPOSE 8099 49879
VOLUME ["/data"]
CMD ["node", "server.cjs"]
