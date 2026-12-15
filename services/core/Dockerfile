FROM golang:1.27.4-bookworm AS source
WORKDIR /src
COPY services/core/go.mod services/core/go.sum ./
RUN go mod download
COPY services/core/*.go ./
COPY services/core/identity ./identity
COPY services/core/catalog ./catalog
COPY services/core/trips ./trips
COPY services/core/commerce ./commerce
COPY services/core/aitools ./aitools

FROM source AS build
RUN CGO_ENABLED=0 go build -trimpath -o /travelos-api .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /travelos-api /travelos-api
EXPOSE 8080
ENTRYPOINT ["/travelos-api"]
