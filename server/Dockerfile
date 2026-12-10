FROM node:20-bookworm-slim

WORKDIR /app

# Install OpenSSL for Prisma compatibility
RUN apt-get update && apt-get install -y openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Copy the project files
COPY . .

# Install dependencies
RUN npm ci

# Generate Prisma Client inside the Docker environment
RUN npx prisma generate --schema=server/prisma/schema.prisma

# Build the backend
RUN npm run build:backend

# Set environment variables
ENV NODE_ENV=production
ENV PORT=5000

# Expose backend port
EXPOSE 5000

# Start the backend
CMD ["npm", "run", "start", "--workspace=server"]