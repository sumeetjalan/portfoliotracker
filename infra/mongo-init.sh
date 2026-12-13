#!/bin/sh
# Runs once, on first start with an empty data volume. Creates least-privilege users so the app never uses root.
set -eu
mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval '
  const app = db.getSiblingDB("portfolio_tracker");
  app.createUser({ user: "app", pwd: process.env.MONGO_APP_PASSWORD, roles: [{ role: "readWrite", db: "portfolio_tracker" }] });
  db.getSiblingDB("admin").createUser({ user: "exporter", pwd: process.env.MONGO_EXPORTER_PASSWORD, roles: [{ role: "clusterMonitor", db: "admin" }] });
'
