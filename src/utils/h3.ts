import { latLngToCell, cellArea, UNITS } from "h3-js";

export const H3_RESOLUTION = 11;

export function getCell(lat: number, lng: number) {
  return latLngToCell(lat, lng, H3_RESOLUTION);
}

export function getCellArea(h3Index: string) {
  return cellArea(h3Index, UNITS.m2);
}
