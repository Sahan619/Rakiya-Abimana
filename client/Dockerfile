
FROM node:20-bookworm-slim

WORKDIR /app

COPY . .

RUN npm ci

ARG NEXT_PUBLIC_API_URL=http://localhost:5001/api
ARG NEXT_PUBLIC_BACKEND_URL=http://localhost:5001

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_BACKEND_URL=$NEXT_PUBLIC_BACKEND_URL
ENV NODE_ENV=production

RUN npm run build:frontend

EXPOSE 3000

CMD ["npm", "run", "start", "--workspace=client"]
