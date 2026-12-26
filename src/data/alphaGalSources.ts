import { dailymedSearchUrl, type AlphaGalMed } from "./alphaGalMeds";

export interface AlphaGalSource {
  label: string;
  url: string;
}

/**
 * Verified reference pages used by the lookup.
 * URLs were checked against the live pages. Do not add guessed article paths.
 */
export const ALPHA_GAL_REFERENCE_SOURCES = {
  cdcAbout: {
    label: "CDC: Alpha-gal Syndrome Overview",
    url: "https://www.cdc.gov/alpha-gal-syndrome/about/",
  },
  cdcProducts: {
    label: "CDC: Products That May Contain Alpha-gal",
    url: "https://www.cdc.gov/alpha-gal-syndrome/data-research/products-containing-alpha-gal/",
  },
  cdcSymptoms: {
    label: "CDC: Alpha-gal Symptoms, Including Gelatin-coated Medicines",
    url: "https://www.cdc.gov/alpha-gal-syndrome/signs-symptoms/",
  },
  agiDrugs: {
    label: "Alpha-gal Information: Medications and Inactive Ingredients",
    url: "https://alphagaldocs.org/everyday-drugs-intro/",
  },
  agiHeparin: {
    label: "Alpha-gal Information: Heparin",
    url: "https://alphagaldocs.org/heparin/",
  },
  agiThyroid: {
    label: "Alpha-gal Information: Thyroid Medication",
    url: "https://alphagaldocs.org/thyroid-medication/",
  },
  agiPancreas: {
    label: "Alpha-gal Information: Pancreatic Enzymes",
    url: "https://alphagaldocs.org/pancreatic-enzymes/",
  },
  agiVaccines: {
    label: "Alpha-gal Information: Vaccines",
    url: "https://alphagaldocs.org/vaccines/",
  },
  agiGelatin: {
    label: "Alpha-gal Information: Gelatin in Medicines and Vaccines",
    url: "https://alphagalinformation.org/gelatin/",
  },
  aaaaiMeds: {
    label: "AAAAI: Alpha-gal and Medications",
    url: "https://www.aaaai.org/allergist-resources/ask-the-expert/answers/2023/alpha-gal",
  },
  pmcPerioperative: {
    label: "NIH / PMC: Perioperative Considerations in Alpha-gal Syndrome",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10902671/",
  },
  pubmedCetuximab: {
    label: "NIH / PubMed: Alpha-gal and Cetuximab",
    url: "https://pubmed.ncbi.nlm.nih.gov/?term=alpha-gal+cetuximab",
  },
  pubmedHeparin: {
    label: "NIH / PubMed: Alpha-gal and Heparin",
    url: "https://pubmed.ncbi.nlm.nih.gov/?term=alpha-gal+heparin",
  },
  pubmedGelatin: {
    label: "NIH / PubMed: Alpha-gal and Gelatin Vaccines",
    url: "https://pubmed.ncbi.nlm.nih.gov/?term=alpha-gal+gelatin+vaccine",
  },
  pubmedMeds: {
    label: "NIH / PubMed: Alpha-gal Syndrome and Medications",
    url: "https://pubmed.ncbi.nlm.nih.gov/?term=alpha-gal+syndrome+medications",
  },
  pillClarity: {
    label: "Pill Clarity: Alpha-gal Syndrome Medication Screening",
    url: "https://www.pillclarity.org/alpha-gal-syndrome",
  },
} as const satisfies Record<string, AlphaGalSource>;

export function dailymedSource(query: string): AlphaGalSource {
  return {
    label: "FDA DailyMed: Prescribing and Inactive Ingredients",
    url: dailymedSearchUrl(query),
  };
}

function medText(med: AlphaGalMed): string {
  return [med.id, med.name, med.genericName, med.drugClass, ...med.brandNames, ...med.aliases, ...med.ingredientsOfConcern]
    .join(" ")
    .toLowerCase();
}

function addUnique(list: AlphaGalSource[], source: AlphaGalSource): void {
  if (!list.some((item) => item.url === source.url)) list.push(source);
}

export function sourcesForMedication(med: AlphaGalMed): AlphaGalSource[] {
  const text = medText(med);
  const sources: AlphaGalSource[] = [dailymedSource(med.dailymedQuery)];

  addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.cdcAbout);
  addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.cdcProducts);

  const heparin = /heparin|enoxaparin|dalteparin|tinzaparin|lovenox|fragmin|innohep/.test(text);
  const cetuximabLike = /cetuximab|erbitux|dinutuximab|unituxin|infliximab|remicade/.test(text);
  const thyroid = /armour|np thyroid|adthyza|desiccated thyroid|porcine thyroid/.test(text);
  const pancreas = /pancrelipase|pancreatin|creon|zenpep|pancreaze|pertzye|viokace/.test(text);
  const vaccine = med.category === "biologics-vaccines" || /vaccine|mmr|varivax|flumist|shingrix|rabies/.test(text);
  const gelatin = /gelatin|gelfoam|surgifoam|surgiflo|floseal|gelofusine|softgel|gummy|liqui-gel|gelcap/.test(text);
  const animalBiologic =
    /antivenom|crofab|anavip|anascorp|atgam|thymoglobulin|digifab|digibind|hyaluronidase|vitrase|amphadase|thrombin|surfactant|curosurf|survanta|infasurf|premarin|equine|ovine|bovine|porcine|rabbit/.test(
      text,
    );
  const excipient = /lactose|magnesium stearate|stearic acid|glycerin|lanolin|gelatin|shellac/.test(text);

  if (heparin) {
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.agiHeparin);
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.pubmedHeparin);
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.aaaaiMeds);
  }
  if (cetuximabLike) {
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.pubmedCetuximab);
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.agiDrugs);
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.pmcPerioperative);
  }
  if (thyroid) addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.agiThyroid);
  if (pancreas) addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.agiPancreas);
  if (vaccine) {
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.agiVaccines);
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.pubmedGelatin);
  }
  if (gelatin) {
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.agiGelatin);
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.cdcSymptoms);
  }
  if (animalBiologic || med.risk === "high") {
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.agiDrugs);
    if (med.category === "perioperative" || med.category === "cardiovascular" || med.category === "biologics-vaccines") {
      addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.pmcPerioperative);
    }
  }
  if (excipient || med.risk === "caution") {
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.agiDrugs);
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.pillClarity);
  }
  if (med.risk === "low") {
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.pillClarity);
    addUnique(sources, ALPHA_GAL_REFERENCE_SOURCES.pubmedMeds);
  }

  return sources;
}
