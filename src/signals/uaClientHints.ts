import type { UAClientHintsBrand, UAClientHintsSignal } from "../types";
import { sha256 } from "../hash";

type HighEntropyValues = Partial<
  Pick<UAClientHintsSignal, "architecture" | "bitness" | "model" | "platformVersion" | "wow64" | "formFactors">
> & { fullVersionList?: UAClientHintsBrand[] };

interface UserAgentData {
  brands: UAClientHintsBrand[];
  mobile: boolean;
  platform: string;
  getHighEntropyValues?: (hints: string[]) => Promise<HighEntropyValues>;
}

const HINTS = ["architecture", "bitness", "formFactors", "fullVersionList", "model", "platformVersion", "wow64"];

const sortBrands = (brands: UAClientHintsBrand[] = []) =>
  brands
    .map(({ brand, version }) => ({ brand, version }))
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.version.localeCompare(b.version));
const listBrands = (brands: UAClientHintsBrand[]) => brands.map((b) => `${b.brand}/${b.version}`).join(",");

export async function collectUaClientHints(): Promise<UAClientHintsSignal> {
  const data = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  if (!data) {
    return {
      available: false, mobile: null, platform: null, architecture: null, bitness: null, model: null,
      platformVersion: null, wow64: null, formFactors: [], brands: [], fullVersionList: [], hash: null,
    };
  }
  const { architecture, bitness, model, platformVersion, wow64, ...lists } =
    (await data.getHighEntropyValues?.(HINTS).catch(() => null)) ?? {};
  const brands = sortBrands(data.brands);
  const fullVersionList = sortBrands(lists.fullVersionList);
  const formFactors = [...(lists.formFactors ?? [])].sort();
  const facts = {
    mobile: data.mobile, platform: data.platform, architecture, bitness, model, platformVersion, wow64,
    brands: listBrands(brands), fullVersionList: listBrands(fullVersionList), formFactors: formFactors.join(","),
  };
  return {
    available: true,
    mobile: data.mobile ?? null,
    platform: data.platform ?? null,
    architecture: architecture ?? null,
    bitness: bitness ?? null,
    model: model ?? null,
    platformVersion: platformVersion ?? null,
    wow64: wow64 ?? null,
    formFactors,
    brands,
    fullVersionList,
    hash: await sha256(Object.entries(facts).map(([name, value]) => `${name}:${value ?? ""}`).join("|")),
  };
}
