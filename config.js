// Configuration PhotoMétéo
window.PM_CONFIG = {
  MODELS: [
    { id: 'ecmwf_ifs025', name: 'ECMWF IFS', origin: 'Centre européen' },
    { id: 'ecmwf_aifs025_single', name: 'ECMWF AIFS', origin: 'IA · Centre européen' },
    { id: 'ncep_gfs_seamless', name: 'NOAA GFS', origin: 'États-Unis' },
    { id: 'icon_seamless', name: 'DWD ICON', origin: 'Allemagne' },
    { id: 'meteofrance_seamless', name: 'Météo-France', origin: 'France' },
    { id: 'jma_seamless', name: 'JMA', origin: 'Japon' }
  ],
  OPEN_METEO: 'https://api.open-meteo.com/v1/forecast',
  GEOCODING: 'https://geocoding-api.open-meteo.com/v1/search',
  OVATION: 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json',
  KP_FORECAST: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
  SOLAR_WIND: 'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json',
  SOLAR_MAG: 'https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json',
  LIGHT_POLLUTION: 'https://www.lightpollutionmap.info/api/queryraster',
  LIGHT_POLLUTION_KEY: '8wFS8ecGbLvrVgP8',
  LIGHT_POLLUTION_LAYER: 'viirs_2023',
  FAV_KEY: 'pm_favs',
  FORECAST_DAYS: 14,
  HOURLY_VARS: 'temperature_2m,precipitation,precipitation_probability,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,relative_humidity_2m,dew_point_2m,wind_speed_10m,wind_gusts_10m,freezing_level_height,apparent_temperature,snowfall,visibility,wind_direction_10m',
  DAILY_VARS: 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,cloud_cover_mean,sunrise,sunset'
};
