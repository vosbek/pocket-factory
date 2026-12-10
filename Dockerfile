# Pocket Factory as one container: Node for the site, Python + shapely for the kit, Chromium for the check picture.
#   podman build -t pocket-factory .
#   podman run -p 10000:10000 -e SITE_PASSWORD=... -e SESSION_SECRET=... -v pf-data:/data pocket-factory
# Keys and passwords are set on the host as environment variables, never in the image.
FROM docker.io/library/node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv chromium fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir "shapely>=2,<3"

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY factory factory
COPY server server
COPY web web
COPY vendor vendor
COPY docker/chromium.sh /usr/local/bin/chromium-headless
RUN chmod 755 /usr/local/bin/chromium-headless && mkdir -p /data && chown node:node /data

ENV NODE_ENV=production PORT=10000 DATA_DIR=/data PYTHON=/opt/venv/bin/python CHROME=/usr/local/bin/chromium-headless
USER node
EXPOSE 10000
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/serve.mjs"]
