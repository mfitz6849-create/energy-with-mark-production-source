import {loadProtectedArchive} from "./private-research-archives.mjs";
export const PRIVATE_STUDIO_CATALOGUES=Object.freeze({"key":"owner/repository-privacy/20261207/private-studio-catalogues/10cecba1dd24c794aa7c87c4a978abb6e8cb4b96a318b0b256101dda1a6108c5.json","sha256":"10cecba1dd24c794aa7c87c4a978abb6e8cb4b96a318b0b256101dda1a6108c5","bytes":294697,"schema":"ewm-private-studio-catalogues-v1","field":null,"count":null});
const names=["studio-source-inventory","studio-platform-caption-catalog","studio-video-release-evidence","studio-recent-library-candidates","studio-video-visual-holds","studio-knowledge-catalog","trusted-library-archives"];
export function validPrivateStudioCatalogues(packet){
 const c=packet?.catalogues;
 if(!c||typeof c!=="object"||Array.isArray(c)||Object.keys(c).length!==names.length)return false;
 if(!names.every(n=>Object.hasOwn(c,n)&&c[n]?.source_path==="functions/"+n+".mjs"&&/^[a-f0-9]{64}$/.test(c[n]?.source_sha256||"")&&c[n]?.values&&typeof c[n].values==="object"))return false;
 const i=c["studio-source-inventory"].values,k=c["studio-knowledge-catalog"].values;
 const r=c["studio-recent-library-candidates"].values,b=c["studio-platform-caption-catalog"].values,e=c["studio-video-release-evidence"].values,h=c["studio-video-visual-holds"].values,t=c["trusted-library-archives"].values;
 if(!Array.isArray(r.RECENT_HELD_STUDIO_CANDIDATES)||!r.RECENT_HELD_STUDIO_CANDIDATES.length||typeof r.RECENT_LIBRARY_SOURCE_OBSERVED_AT!=="string"||!Array.isArray(b.STUDIO_PLATFORM_CAPTION_BUNDLES)||b.STUDIO_PLATFORM_CAPTION_BUNDLES.length!==7||!Array.isArray(e.VIDEO_RELEASE_EVIDENCE)||e.VIDEO_RELEASE_EVIDENCE.length!==7||!h.STUDIO_VIDEO_VISUAL_HOLDS||typeof h.STUDIO_VIDEO_VISUAL_HOLDS!=="object"||Array.isArray(h.STUDIO_VIDEO_VISUAL_HOLDS)||!Array.isArray(t.TRUSTED_LIBRARY_ARCHIVES)||t.TRUSTED_LIBRARY_ARCHIVES.length!==4)return false;
 return Array.isArray(i.EXISTING_HELD_STUDIO_SOURCES)&&i.EXISTING_HELD_STUDIO_SOURCES.length===101&&typeof i.INVENTORY_OBSERVED_AT==="string"&&Array.isArray(k.HISTORICAL_KNOWLEDGE_SOURCES)&&k.HISTORICAL_KNOWLEDGE_SOURCES.length===4&&Array.isArray(k.STUDIO_REFERENCE_PACKS)&&k.STUDIO_REFERENCE_PACKS.length===7&&Array.isArray(k.PUBLIC_KNOWLEDGE_SOURCES)&&k.PUBLIC_KNOWLEDGE_SOURCES.length===5;
}
export async function loadPrivateStudioCatalogues(bucket){const packet=await loadProtectedArchive(bucket,PRIVATE_STUDIO_CATALOGUES);return validPrivateStudioCatalogues(packet)?packet.catalogues:null;}

// Each request receives an immutable, verified source snapshot; never a process-global mutable catalogue.
export async function loadPrivateStudioPolicy(bucket){
 const c=await loadPrivateStudioCatalogues(bucket);if(!c)return null;
 const holds=c["studio-video-visual-holds"].values.STUDIO_VIDEO_VISUAL_HOLDS;
 const archives=c["trusted-library-archives"].values.TRUSTED_LIBRARY_ARCHIVES;
 return {...c["studio-recent-library-candidates"].values,...c["studio-platform-caption-catalog"].values,...c["studio-video-release-evidence"].values,
 getStudioVisualHold:(sha,sourceId)=>{const finding=holds[String(sha||"").toLowerCase()];return finding?.source_id===sourceId?finding:null;},
 exactTrustedArchive:v=>archives.find(x=>x.source_id===v?.source_id&&x.filename===v?.filename&&x.sha256===String(v?.sha256||"").toLowerCase()&&x.bytes===v?.bytes)||null};
}
