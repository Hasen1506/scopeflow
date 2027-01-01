import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin, Anek_Tamil, Fraunces, Instrument_Sans } from "next/font/google";
import { Toaster } from "sonner";
import { SiteFooter, SkipLink } from "./site-footer";
import { SESSION_HINT_KEY, themeScript } from "@/lib/theme";
import { configuredOrigin } from "@/lib/origin";
import { SITE_ORIGIN_FALLBACK } from "@/config/site";
import { ThemeProvider } from "./components/slots/theme-switcher";
import { AuthProvider } from "@/lib/auth/client";
import { AppLangProvider } from "./components/app-lang-provider";
import Advisor from "./components/advisor";
import "./globals.css";
import "./print.css";

// Two families in the first look (see the TYPE SCALE in globals.css): Fraunces for display, Instrument Sans for UI.
// Fraunces is loaded with its optical-size axis, so 56px headings get the display cut and 14px italics the
// sturdier text cut (font-optical-sizing:auto). display: swap with next/font's metric-matched fallback, so the
// swap causes no layout shift. Not preloaded: only those who keep the old look use them.
const fraunces = Fraunces({ subsets: ["latin"], weight: "variable", axes: ["opsz"], style: ["normal", "italic"], variable: "--font-fraunces", display: "swap", preload: false });
const instrument = Instrument_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-instrument", display: "swap", preload: false });
// The new look's own family, in the three scripts the owner's side speaks. Latin is on every page, so it is fetched
// first: arriving late, it re-wrapped the heading and moved the page. The other two come only when their script is used.
const anekLatin = Anek_Latin({ subsets: ["latin"], weight: "variable", axes: ["wdth"], variable: "--font-anek-latin", display: "swap" });
const anekDevanagari = Anek_Devanagari({ subsets: ["devanagari"], weight: "variable", axes: ["wdth"], variable: "--font-anek-devanagari", display: "swap", preload: false });
const anekTamil = Anek_Tamil({ subsets: ["tamil"], weight: "variable", axes: ["wdth"], variable: "--font-anek-tamil", display: "swap", preload: false });

// M11 (gap audit): a canonical base and a share card for WhatsApp/LinkedIn links. No client data:
// review pages inherit only this generic card.
const SITE_NAME = "ContractLock";
const SITE_TITLE = "ContractLock – agree the work and the price in writing";
const SITE_DESCRIPTION = "Write a scope, send a private link, and your client agrees without an account. Changes, deliveries and payments stay on one signed record.";
const SITE_ORIGIN = configuredOrigin() ?? SITE_ORIGIN_FALLBACK;

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE_NAME,
  url: SITE_ORIGIN,
  applicationCategory: "BusinessApplication",
  operatingSystem: "All",
  description: SITE_DESCRIPTION,
  featureList: [
    "Scopes your client approves from a private link",
    "Change orders, deliveries, invoices and payments on one signed record",
    "Quote and rental agreement checks",
    "Records anyone can verify outside the app",
    "MSME late-payment interest calculator",
  ],
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
  },
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "ContractLock",
    "client approval link",
    "WhatsApp agreement proof",
    "vendor contract app",
    "change order approval",
    "wedding vendor terms",
    "scope of work confirmation",
    "verify a signed agreement",
    "MSME late payment interest calculator",
  ],
  // Each page is its own canonical address ("./" is the page being served). A fixed "/" here told search
  // engines that every page is a copy of the home page.
  alternates: {
    canonical: "./",
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: SITE_ORIGIN,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: SITE_TITLE,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/opengraph-image"],
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export const viewport: Viewport = {
  // The new look's page colours (lib/theme.ts); syncThemeColor() follows any other choice.
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#FFFFFF" }, { media: "(prefers-color-scheme: dark)", color: "#0E1513" }],
};

// Preview/dev-only compatibility guard: when embedded inside a host iframe bridge that defines window.fetch
// with a getter only (no setter), Next.js dev tooling (e.g. navigation-testing-lock.js) throws a TypeError
// when assigning window.fetch. Preserve the bridge getter while adding a safe delegating setter in dev only.
const devFetchCompatScript =
  process.env.NODE_ENV !== "production"
    ? "try{var _fd=Object.getOwnPropertyDescriptor(window,'fetch');if(_fd&&_fd.configurable&&_fd.get&&!_fd.set){var _fv=_fd.get.call(window);Object.defineProperty(window,'fetch',{configurable:true,enumerable:_fd.enumerable!==false,get:function(){return _fv;},set:function(v){if(typeof v==='function')_fv=v;}});}}catch(e){}"
    : "";

// Before first paint: applies the saved theme/mode (lib/theme.ts, no flash) and marks a returning signed-in
// owner, so the workspace heading shows without a layout shift.
const sessionScript = `${devFetchCompatScript}${themeScript}try{if(localStorage.getItem('${SESSION_HINT_KEY}')==='1')document.documentElement.dataset.auth='in'}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="e" data-mode="system" data-scheme="light" className={`${fraunces.variable} ${instrument.variable} ${anekLatin.variable} ${anekDevanagari.variable} ${anekTamil.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: sessionScript }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </head>
      <body className="antialiased"><AuthProvider><AppLangProvider><SkipLink />{children}<SiteFooter /><Advisor /><ThemeProvider /><Toaster position="bottom-center" duration={2600} /></AppLangProvider></AuthProvider></body>
    </html>
  );
}
