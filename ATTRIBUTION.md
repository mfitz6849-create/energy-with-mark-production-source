# Data and estimate attribution

## ABS Postal Areas

The postcode reference lookup is derived from the Australian Bureau of Statistics (ABS), *Australian Statistical Geography Standard (ASGS) Edition 3 — Postal Areas 2021, GDA2020 Shapefile*.

- Dataset: https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-3-july-2021-june-2026/access-and-downloads/digital-boundary-files
- Attribution: © Commonwealth of Australia, Australian Bureau of Statistics.
- Licence: Creative Commons Attribution 4.0 International (CC BY 4.0).
- The lookup stores approximate planar centroids computed in longitude and latitude. A centroid represents an ABS postal area, not a property's address or roof. Large rural postal areas have lower location precision.
- Build script: `scripts/build-postcode-centroids.py`.

## Solar performance resource

The preliminary estimator uses the European Commission Joint Research Centre's PVGIS v6 API, ERA5 resource, for 2014–2025. Its location is the approximate ABS postal-area centroid. Generation results are broad reference estimates, not a roof-specific design or guarantee.

- Documentation: https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/using-pvgis-6/using-pvgis_en

## Installed-price reference

The indicative installed-price range starts from the September 2026 city price index summarized by SolarAnswers. The reference includes GST and the federal solar STC discount in the cited benchmark; the estimate applies a broad adjustment range and does not include state or territory incentives.

- Reference: https://solaranswers.com.au/guides/how-much-does-solar-cost
