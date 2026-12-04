/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Browser key for Google Places API (New). When unset, address search uses Photon. */
  readonly VITE_GOOGLE_MAPS_API_KEY?: string
}
