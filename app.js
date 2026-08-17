import * as maplibregl from "./vendor/maplibre-gl.mjs";

const STORAGE_KEY = "ultra-feature-marks";
const SOURCE_ID = "ultra-features";
const FILL_LAYER_ID = "ultra-feature-fills";
const OUTLINE_LAYER_ID = "ultra-feature-outlines";
const LABEL_LAYER_ID = "ultra-feature-labels";

const statusElement = document.querySelector("#map-status");
const statusMessage = document.querySelector("#status-message");
const markedCount = document.querySelector("#marked-count");
const totalCount = document.querySelector("#total-count");

let collection;
let marks = readMarks();
let featuresReady = false;

function featureKey(feature, index) {
  const name = feature.properties?.name;
  if (typeof name === "string" && name.trim()) return name;
  if (feature.id !== undefined && feature.id !== null) return String(feature.id);

  const propertyId = feature.properties?.["@id"];
  return propertyId !== undefined && propertyId !== null
    ? String(propertyId)
    : `feature-${index}`;
}

function readMarks() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (!value) return {};
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function prepareFeatures(data) {
  data.features.forEach((feature, index) => {
    const key = featureKey(feature, index);
    const mapSafeProperties = Object.fromEntries(
      Object.entries(feature.properties ?? {}).filter(([, value]) =>
        value === null || ["string", "number", "boolean"].includes(typeof value),
      ),
    );

    feature.properties = {
      ...mapSafeProperties,
      __key: key,
      __marked: marks[key] === true,
    };
  });
}

function updateCount() {
  const count = collection.features.filter(
    (feature) => feature.properties?.__marked === true,
  ).length;
  markedCount.textContent = String(count);
}

function collectionBounds(data) {
  const bounds = new maplibregl.LngLatBounds();

  const visit = (coordinates) => {
    if (!Array.isArray(coordinates)) return;
    if (
      coordinates.length >= 2 &&
      typeof coordinates[0] === "number" &&
      typeof coordinates[1] === "number"
    ) {
      bounds.extend([coordinates[0], coordinates[1]]);
      return;
    }
    coordinates.forEach(visit);
  };

  data.features.forEach((feature) => visit(feature.geometry?.coordinates));
  return bounds;
}

function hideStatus() {
  statusElement.hidden = true;
}

function showError(message) {
  statusElement.hidden = false;
  statusElement.classList.add("map-status-error");
  statusElement.querySelector(".spinner")?.remove();
  statusMessage.textContent = message;
}

function showPopup(map, event, key, isMarked) {
  const content = document.createElement("div");
  content.className = "map-popup-content";

  const label = document.createElement("strong");
  label.textContent = key;

  const state = document.createElement("span");
  state.textContent = isMarked ? "Marked" : "Not marked";
  state.className = isMarked ? "popup-marked" : "popup-unmarked";
  content.append(label, state);

  new maplibregl.Popup({ offset: 10, closeButton: false })
    .setLngLat(event.lngLat)
    .setDOMContent(content)
    .addTo(map);
}

async function initialize() {
  try {
    const response = await fetch("./data/ultra.geojson");
    if (!response.ok) throw new Error("Could not load GeoJSON");

    collection = await response.json();
    prepareFeatures(collection);
    totalCount.textContent = String(collection.features.length);
    updateCount();

    maplibregl.setWorkerUrl("./vendor/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: "map",
      style: "https://tiles.openfreemap.org/styles/positron",
      center: [-122.332, 47.606],
      zoom: 10,
      attributionControl: true,
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "bottom-right",
    );

    map.on("error", (event) => {
      console.error("MapLibre:", event.error ?? event);
    });

    map.once("style.load", () => {
      map.addSource(SOURCE_ID, {
        type: "geojson",
        data: collection,
      });

      map.addLayer({
        id: FILL_LAYER_ID,
        type: "fill",
        source: SOURCE_ID,
        paint: {
          "fill-color": [
            "case",
            ["boolean", ["get", "__marked"], false],
            "#2f9e67",
            "#ed9b40",
          ],
          "fill-opacity": [
            "case",
            ["boolean", ["get", "__marked"], false],
            0.72,
            0.58,
          ],
        },
      });

      map.addLayer({
        id: OUTLINE_LAYER_ID,
        type: "line",
        source: SOURCE_ID,
        paint: {
          "line-color": [
            "case",
            ["boolean", ["get", "__marked"], false],
            "#11613b",
            "#9b5714",
          ],
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.7, 15, 2],
          "line-opacity": 0.95,
        },
      });

      map.addLayer({
        id: LABEL_LAYER_ID,
        type: "symbol",
        source: SOURCE_ID,
        minzoom: 9,
        filter: ["all", ["has", "name"], ["!=", ["get", "name"], ""]],
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            9,
            9,
            13,
            12,
            16,
            14,
          ],
          "text-max-width": 9,
          "text-padding": 3,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": [
            "case",
            ["boolean", ["get", "__marked"], false],
            "#0d5634",
            "#74400f",
          ],
          "text-halo-color": "rgba(255, 253, 246, 0.96)",
          "text-halo-width": 1.7,
          "text-halo-blur": 0.4,
        },
      });

      const bounds = collectionBounds(collection);
      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, {
          padding: { top: 96, right: 52, bottom: 52, left: 52 },
          duration: 0,
        });
      }

      const sourceReady = (event) => {
        if (event.sourceId !== SOURCE_ID || !event.isSourceLoaded) return;
        featuresReady = true;
        hideStatus();
        map.off("sourcedata", sourceReady);
      };
      map.on("sourcedata", sourceReady);

      map.on("click", FILL_LAYER_ID, (event) => {
        const key = event.features?.[0]?.properties?.__key;
        if (typeof key !== "string") return;

        const nextMarked = marks[key] !== true;
        marks = { ...marks, [key]: nextMarked };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(marks));

        collection.features.forEach((feature) => {
          if (feature.properties?.__key === key) {
            feature.properties.__marked = nextMarked;
          }
        });

        map.getSource(SOURCE_ID).setData(collection);
        updateCount();
        showPopup(map, event, key, nextMarked);
      });

      map.on("mouseenter", FILL_LAYER_ID, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", FILL_LAYER_ID, () => {
        map.getCanvas().style.cursor = "";
      });
    });

    window.setTimeout(() => {
      if (!featuresReady) {
        showError("The map could not finish loading. Please refresh to try again.");
      }
    }, 12000);
  } catch (error) {
    console.error(error);
    showError("The map could not be loaded. Please refresh to try again.");
  }
}

initialize();
