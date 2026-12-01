# Stage 1: Build static Go binary
FROM golang:1.23-alpine AS builder
WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o sync-server .

# Stage 2: Minimal runtime image (~15MB)
FROM alpine:3.20
RUN apk --no-cache add ca-certificates
WORKDIR /app

COPY --from=builder /app/sync-server .
EXPOSE 8080

CMD ["./sync-server"]
