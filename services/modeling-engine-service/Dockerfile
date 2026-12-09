FROM docker.io/library/node:22-alpine
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY services/modeling-engine-service/package.json ./services/modeling-engine-service/
COPY services/workspace-service/package.json ./services/workspace-service/
COPY services/ai-agent-service/package.json ./services/ai-agent-service/
COPY services/vcs-mock-service/package.json ./services/vcs-mock-service/
COPY frontend/package.json ./frontend/

RUN npm ci --workspace=@uml/modeling-engine-service --include-workspace-root

COPY packages/shared ./packages/shared
COPY services/modeling-engine-service ./services/modeling-engine-service

WORKDIR /app/services/modeling-engine-service
CMD ["npx", "tsx", "src/index.ts"]
