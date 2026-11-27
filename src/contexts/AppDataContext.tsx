import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import Papa from "papaparse";
import { isInstagramPublicationUrl } from "../components/InstagramEmbed";

type AppConfig = {
  whatsapp: string;
  pix: string;
  logo: string;
  googleAnalyticsId?: string;
  beltVideoUrl?: string;
};

export type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  images: string[];
  category?: string;
  sizes?: string[];
  colors?: string[];
  variations?: string[];
  customizable?: boolean;
  available?: boolean;
  stockControlled?: boolean;
  stockQuantity?: number;
  stockByVariant?: Record<string, number>;
  order?: number;
  canal?: "store" | "madeirastore" | "ambos";
  active?: boolean;
};

export type Notice = {
  id: string;
  title: string;
  image: string;
  instagramUrl?: string;
  showPopup: boolean;
  link?: string;
  type: 'aviso' | 'evento';
  date?: string; // Data ISO (YYYY-MM-DD) ou DD/MM/YYYY
  formattedDate?: string;
};

type AppData = {
  config: AppConfig;
  products: Product[];
  madeiraStoreProducts: Product[];
  notices: Notice[];
  events: Notice[];
  kataVideos: Record<string, string>;
  techniqueVideos: Record<string, string>;
  techniqueImages: Record<string, string>;
  loading: boolean;
  eventsError: boolean;
  productsError: boolean;
  madeiraStoreProductsError: boolean;
};

const AppDataContext = createContext<AppData | undefined>(undefined);

const SHEET_ID = "1cqiHLjSY7tCKnur0FMH8s5lU2EUbSGB4vC6g2ABTjCM";

function extractCleanUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  try {
    let cleanString = rawUrl;
    const url = new URL(rawUrl);
    
    // 1. Remove Google redirect if present
    if (url.hostname === "www.google.com" && url.pathname === "/url") {
      const q = url.searchParams.get("q");
      if (q) cleanString = q;
    }

    const finalUrl = new URL(cleanString);
    
    // 2. Convert imgur.com/ID to i.imgur.com/ID.jpeg (direct image link required for <img> tags)
    if (finalUrl.hostname === "imgur.com" && finalUrl.pathname.length > 1) {
      return `https://i.imgur.com${finalUrl.pathname}.jpeg`;
    }

    return cleanString;
  } catch (e) {
    return rawUrl; // Return as-is if it's not a valid URL
  }
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>({
    config: {
      whatsapp: "5521968384077",
      pix: "21973681109",
      logo: "https://i.imgur.com/fECU6ud.png"
    },
    products: [],
    madeiraStoreProducts: [],
    notices: [],
    events: [],
    kataVideos: {},
    techniqueVideos: {},
    techniqueImages: {},
    loading: true,
    eventsError: false,
    productsError: false,
    madeiraStoreProductsError: false
  });

  useEffect(() => {
    async function fetchData() {
      try {
        // Fetch Config
        const configUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Configuracoes`;
        const configRes = await fetch(configUrl);
        const configCsv = await configRes.text();
        
        const parsedConfig = Papa.parse(configCsv, { header: true }).data as any[];
        const configObj: AppConfig = {
          whatsapp: "5521968384077", // default fallbacks
          pix: "21973681109",
          logo: "https://i.imgur.com/fECU6ud.png"
        };
        
        parsedConfig.forEach(row => {
          if (!row.chave) return;
          const key = row.chave.toLowerCase().trim();
          const value = (row.valor || "").trim();
          if (key === "whatsapp") {
            const digits = value.replace(/\D/g, "");
            const normalized = digits.length === 11 ? `55${digits}` : digits;
            if (/^55\d{11}$/.test(normalized)) configObj.whatsapp = normalized;
          }
          if (key === "pix") configObj.pix = value;
          if (key === "logo" && value) configObj.logo = extractCleanUrl(value);
          if (key === "google_analytics_id" && value) configObj.googleAnalyticsId = value;
          if (key === "video_faixa" && value) configObj.beltVideoUrl = value;
        });

        // Helper to split comma-separated or semicolon-separated lists
        const parseList = (val?: string): string[] | undefined => {
          if (!val) return undefined;
          const items = val
            .split(/[,;\n]/)
            .map(s => s.trim())
            .filter(Boolean);
          return items.length > 0 ? items : undefined;
        };

        // Helper to parse boolean
        const parseBool = (val?: string): boolean | undefined => {
          if (!val) return undefined;
          const clean = val.toLowerCase().trim();
          if (["sim", "true", "1", "ativo", "disponivel", "disponível", "yes"].includes(clean)) return true;
          if (["nao", "não", "false", "0", "inativo", "indisponivel", "indisponível", "no"].includes(clean)) return false;
          return undefined;
        };

        // Fetch Products
        let productsList: Product[] = [];
        let hasProductsError = false;
        try {
          const productsUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Produtos`;
          const productsRes = await fetch(productsUrl);
          if (productsRes.ok) {
            const productsCsv = await productsRes.text();
            const parsedProducts = Papa.parse(productsCsv, { header: true }).data as any[];
            
            productsList = parsedProducts
              .filter(row => row && row.id && String(row.id).trim() !== "")
              .map(row => {
                const isActive = parseBool(row.ativo ?? row.active);
                // If explicitly marked as inactive (false), respect it; if omitted, default to true
                const active = isActive !== false;

                const isAvailable = parseBool(row.disponibilidade ?? row.disponivel ?? row.available);
                const available = isAvailable !== false;

                const rawOrder = row.ordem ?? row.order;
                const order = rawOrder ? parseInt(String(rawOrder), 10) : undefined;
                const stockControlled = parseBool(row.estoqueControlado ?? row.stockControlled) === true;
                const stockQuantityRaw = Number(row.estoqueAtual ?? row.stockQuantity ?? 0);
                let stockByVariant: Record<string, number> | undefined;
                try {
                  const rawStock = String(row.estoqueVariacoes ?? row.stockByVariant ?? "").trim();
                  if (rawStock) {
                    const parsedStock = JSON.parse(rawStock);
                    if (parsedStock && typeof parsedStock === "object" && !Array.isArray(parsedStock)) {
                      stockByVariant = Object.fromEntries(
                        Object.entries(parsedStock).map(([key, value]) => [key, Math.max(0, Number(value) || 0)])
                      );
                    }
                  }
                } catch {
                  stockByVariant = undefined;
                }

                return {
                  id: String(row.id).trim(),
                  name: (row.nome || row.name || "").trim(),
                  description: (row.descricao || row.description || "").trim(),
                  price: parseFloat(row.preco || row.price || "0"),
                  images: [row.imagem1, row.imagem2, row.imagem3]
                    .filter(img => img && String(img).trim() !== "")
                    .map(img => extractCleanUrl(String(img).trim())),
                  category: (row.categoria || row.category || "").trim() || undefined,
                  sizes: parseList(row.tamanhos || row.sizes || row.tamanho),
                  colors: parseList(row.cores || row.colors || row.cor),
                  variations: parseList(row.variacoes || row.variations || row.variacao),
                  customizable: parseBool(row.personalizado || row.personalizavel || row.customizable),
                  available,
                  stockControlled,
                  stockQuantity: stockControlled ? Math.max(0, stockQuantityRaw || 0) : undefined,
                  stockByVariant: stockControlled ? stockByVariant : undefined,
                  order: isNaN(Number(order)) ? undefined : order,
                  canal: ((): "store" | "madeirastore" | "ambos" => {
                    const rawCanal = String(row.canal || row.channel || "").toLowerCase().trim();
                    if (rawCanal === "madeirastore") return "madeirastore";
                    if (rawCanal === "ambos" || rawCanal === "ambas" || rawCanal === "both") return "ambos";
                    return "store";
                  })(),
                  active
                };
              })
              .filter(product => product.active); // Only active products displayed in store

            // Sort by order if provided, otherwise preserve sheet order
            productsList.sort((a, b) => {
              if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
              if (a.order !== undefined) return -1;
              if (b.order !== undefined) return 1;
              return 0;
            });
          } else {
            console.warn(`Could not fetch Produtos sheet. Status: ${productsRes.status}`);
            hasProductsError = true;
          }
        } catch (pErr) {
          console.error("Could not fetch Produtos sheet due to network error", pErr);
          hasProductsError = true;
        }

        // Fetch MadeiraStore Products (source exclusiva: Produtos_MadeiraStore)
        let madeiraStoreProductsList: Product[] = [];
        let hasMadeiraStoreProductsError = false;
        try {
          const madeiraStoreProductsUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Produtos_MadeiraStore&ts=${Date.now()}`;
          const madeiraStoreProductsRes = await fetch(madeiraStoreProductsUrl, { cache: "no-store" });
          if (madeiraStoreProductsRes.ok) {
            const madeiraStoreProductsCsv = await madeiraStoreProductsRes.text();
            const parsedMadeiraStoreProducts = Papa.parse(madeiraStoreProductsCsv, { header: true }).data as any[];

            madeiraStoreProductsList = parsedMadeiraStoreProducts
              .filter(row => row && row.id && String(row.id).trim() !== "")
              .map(row => {
                const isActive = parseBool(row.ativo ?? row.active);
                const active = isActive !== false;

                const isAvailable = parseBool(row.disponibilidade ?? row.disponivel ?? row.available);
                const available = isAvailable !== false;

                const rawOrder = row.ordem ?? row.order;
                const order = rawOrder ? parseInt(String(rawOrder), 10) : undefined;

                return {
                  id: String(row.id).trim(),
                  name: (row.nome || row.name || "").trim(),
                  description: (row.descricao || row.description || "").trim(),
                  price: parseFloat(row.preco || row.price || "0"),
                  images: [row.imagem1, row.imagem2, row.imagem3]
                    .filter(img => img && String(img).trim() !== "")
                    .map(img => extractCleanUrl(String(img).trim())),
                  category: (row.categoria || row.category || "").trim() || undefined,
                  sizes: parseList(row.tamanhos || row.sizes || row.tamanho),
                  colors: parseList(row.cores || row.colors || row.cor),
                  variations: parseList(row.variacoes || row.variations || row.variacao),
                  customizable: parseBool(row.personalizado || row.personalizavel || row.customizable),
                  available,
                  order: isNaN(Number(order)) ? undefined : order,
                  canal: "madeirastore" as const,
                  active
                };
              })
              .filter(product => product.active);

            madeiraStoreProductsList.sort((a, b) => {
              if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
              if (a.order !== undefined) return -1;
              if (b.order !== undefined) return 1;
              return 0;
            });
          } else {
            console.warn(`Could not fetch Produtos_MadeiraStore sheet. Status: ${madeiraStoreProductsRes.status}`);
            hasMadeiraStoreProductsError = true;
          }
        } catch (pErr) {
          console.error("Could not fetch Produtos_MadeiraStore sheet due to network error", pErr);
          hasMadeiraStoreProductsError = true;
        }

        // Fetch Notices (Avisos)
        let noticesList: Notice[] = [];
        try {
          const noticesUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Avisos`;
          const noticesRes = await fetch(noticesUrl);
          if (noticesRes.ok) {
            const noticesCsv = await noticesRes.text();
            const parsedNotices = Papa.parse(noticesCsv, { header: true }).data as any[];
            noticesList = parsedNotices
              .filter(row => row.id)
              .map(row => {
                const rawImage = (row.imagem || row.image || "").trim();
                const buttonLink = String(
                  row.link_botao || row.link || row.url || ""
                ).trim();

                const explicitInstagramUrl = String(
                  row.instagram || row.instagram_url || row.link_instagram || ""
                ).trim();

                const instagramUrl =
                  explicitInstagramUrl ||
                  (isInstagramPublicationUrl(buttonLink) ? buttonLink : "") ||
                  (isInstagramPublicationUrl(rawImage) ? rawImage : "");

                return {
                  id: row.id,
                  title: row.titulo || row.title || "",
                  image: rawImage && !isInstagramPublicationUrl(rawImage) ? extractCleanUrl(rawImage) : "",
                  instagramUrl: isInstagramPublicationUrl(instagramUrl) ? instagramUrl : undefined,
                  link: buttonLink && !isInstagramPublicationUrl(buttonLink) ? buttonLink : undefined,
                  showPopup: (row.mostrar_popup || "").toLowerCase().trim() === "sim",
                  type: 'aviso' as const
                };
              }).reverse(); // Reverse so the newest (bottom of sheet) comes first
          }
        } catch (err) {
          console.warn("Could not fetch Avisos sheet. It might not exist yet.", err);
        }

        // Fetch Events (Eventos)
        let eventsList: Notice[] = [];
        let hasEventsError = false;
        try {
          const eventsUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Eventos`;
          const eventsRes = await fetch(eventsUrl);
          if (eventsRes.ok) {
            const eventsCsv = await eventsRes.text();
            const parsedEvents = Papa.parse(eventsCsv, { header: true }).data as any[];
            eventsList = parsedEvents
              .filter(row => row && row.id && String(row.id).trim() !== "")
              .map(row => ({
                id: String(row.id).trim(),
                title: row.titulo || row.title || "",
                image: extractCleanUrl((row.imagem || row.image || "").trim()),
                showPopup: (row.mostrar_popup || "").toLowerCase().trim() === "sim",
                link: (row.link_album || row.link || "").trim(),
                type: 'evento' as const,
                date: (row.data || row.date || row.data_evento || row.event_date || "").trim()
              })).reverse();
          } else {
            console.warn(`Could not fetch Eventos sheet. Status: ${eventsRes.status}`);
            hasEventsError = true;
          }
        } catch (err) {
          console.warn("Could not fetch Eventos sheet due to network/parsing error.", err);
          hasEventsError = true;
        }

        // Fetch Katas Videos
        let kataVideosMap: Record<string, string> = {};
        try {
          const katasUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Katas`;
          const katasRes = await fetch(katasUrl);
          if (katasRes.ok) {
            const katasCsv = await katasRes.text();
            const parsedKatas = Papa.parse(katasCsv, { header: true }).data as any[];
            parsedKatas.forEach(row => {
              if (row.id && row.video_url) {
                kataVideosMap[row.id.trim()] = row.video_url.trim();
              }
            });
          }
        } catch (err) {
          console.warn("Could not fetch Katas sheet. It might not exist yet.", err);
        }

        // Fetch Tecnicas Videos e Imagens
        let techniqueVideosMap: Record<string, string> = {};
        let techniqueImagesMap: Record<string, string> = {};
        try {
          const tecUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Tecnicas`;
          const tecRes = await fetch(tecUrl);
          if (tecRes.ok) {
            const tecCsv = await tecRes.text();
            const parsedTec = Papa.parse(tecCsv, { header: true }).data as any[];
            parsedTec.forEach(row => {
              if (row.id) {
                if (row.video_url) {
                  techniqueVideosMap[row.id.trim()] = row.video_url.trim();
                }
                if (row.imagem || row.image_url) {
                  techniqueImagesMap[row.id.trim()] = (row.imagem || row.image_url).trim();
                }
              }
            });
          }
        } catch (err) {
          console.warn("Could not fetch Tecnicas sheet. It might not exist yet.", err);
        }

        setData({
          config: configObj,
          products: productsList,
          madeiraStoreProducts: madeiraStoreProductsList,
          notices: noticesList,
          events: eventsList,
          kataVideos: kataVideosMap,
          techniqueVideos: techniqueVideosMap,
          techniqueImages: techniqueImagesMap,
          loading: false,
          eventsError: hasEventsError,
          productsError: hasProductsError,
          madeiraStoreProductsError: hasMadeiraStoreProductsError
        });

        // Dynamically update the app icon (favicon) based on the loaded logo
        if (configObj.logo) {
          const iconLink = document.querySelector("link[rel='icon']") as HTMLLinkElement;
          if (iconLink) iconLink.href = configObj.logo;

          const appleIconLink = document.querySelector("link[rel='apple-touch-icon']") as HTMLLinkElement;
          if (appleIconLink) appleIconLink.href = configObj.logo;
        }
      } catch (error) {
        console.error("Failed to fetch data from sheets:", error);
        setData(prev => ({ ...prev, loading: false }));
      }
    }
    fetchData();
  }, []);

  return (
    <AppDataContext.Provider value={data}>
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const context = useContext(AppDataContext);
  if (context === undefined) {
    throw new Error("useAppData must be used within an AppDataProvider");
  }
  return context;
}
