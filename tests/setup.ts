// tsyringe refuses to load before the reflect polyfill; service modules
// import tsyringe for their @injectable/@inject declarations, so every
// test entry needs the polyfill installed before any of them evaluate.
import "reflect-metadata"
