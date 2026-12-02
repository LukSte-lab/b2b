FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-venv make g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN python3 -m venv /opt/garmin \
  && /opt/garmin/bin/pip install --no-cache-dir -r requirements.txt
ENV NODE_ENV=production
ENV DATABASE_PATH=/data/training.db
ENV GARMIN_PYTHON=/opt/garmin/bin/python
ENV GARMIN_TOKEN_DIR=/data/garmin
RUN npm run build
EXPOSE 43123
CMD ["npm", "start"]
