const sources = new Map([
  ["../postcode-centroids", `export const POSTCODE_CENTROIDS={"3000":{"latitude":-37.8136,"longitude":144.9631,"areaKm2":2.4}};`],
  ["./solar-estimate", `
    export const cityBenchmarks=[{city:"Melbourne",latitude:-37.8136,longitude:144.9631,six_kw_aud:5790,ten_kw_aud:8900}];
    export async function fetchSolarResource(){
      globalThis.__ewmSolarFetchCount=(globalThis.__ewmSolarFetchCount??0)+1;
      return {annual_kwh_per_kw:1300,year_to_year_sd_kwh_per_kw:90,monthly_kwh_per_kw:Array(12).fill(1300/12),tilt_degrees:28,source:"synthetic test resource"};
    }
  `],
]);

export async function resolve(specifier, context, nextResolve) {
  if (context.parentURL?.endsWith("/functions/api/detailed-estimate.ts") && sources.has(specifier)) {
    return { url: `data:text/javascript,${encodeURIComponent(sources.get(specifier))}`, shortCircuit: true };
  }
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (specifier.startsWith(".") && !/\\.[a-z0-9]+$/i.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    throw error;
  }
}
