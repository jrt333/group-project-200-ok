export const BASE_URL =
  typeof process.env.REACT_APP_BASE_URL === "string"
    ? process.env.REACT_APP_BASE_URL.trim()
    : process.env.REACT_APP_BASE_URL;
