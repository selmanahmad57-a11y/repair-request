// hardcode-ok: rayon moyen de la Terre en km (constante physique, formule de haversine)
const EARTH_RADIUS_KM = 6371;
// hardcode-ok: conversion degrés → radians
const DEGREES = 180;
// hardcode-ok: facteurs de la formule de haversine (demi-angle, carré, diamètre)
const HALF = 2;

export interface Point {
  latitude: number;
  longitude: number;
}

const radians = (degrees: number) => (degrees * Math.PI) / DEGREES;

/** Distance à vol d'oiseau entre deux points (formule de haversine), en km. */
export function distanceKm(a: Point, b: Point): number {
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / HALF) ** HALF + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / HALF) ** HALF;
  return HALF * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}
