// Homepage "Selected work": the six repositories pinned on
// github.com/harshgavandit, in the same order. Every other project lives in
// the catalog at /archive/ (with its case study, where one exists).
// Summaries follow the pinned repositories' own descriptions.

export type FeaturedProject = {
  /** Project slug in src/data/*.json. */
  slug: string;
  title: string;
  summary: string;
  stack: string[];
  /** Capture for projects without one in src/data/projectCaptures.ts. */
  image?: { src: string; alt: string; width: number; height: number };
};

export const featuredProjects: FeaturedProject[] = [
  {
    slug: "symposium-rag-semantic-cache",
    title: "Symposium RAG",
    summary:
      "PDF question answering with page citations, corpus-aware exact and semantic caching, and shared Redis request limits.",
    stack: ["Python", "FastAPI", "OpenAI", "Redis"],
  },
  {
    slug: "hybrid-rag-documentation-assistant",
    title: "Docwise",
    summary:
      "Documentation assistant combining keyword (BM25) and vector retrieval, with source-linked answers and a FastAPI/ONNX deployment.",
    stack: ["Python", "FastAPI", "ONNX Runtime", "OpenAI"],
  },
  {
    slug: "agri-samaj-community-platform",
    title: "Agri Samaj",
    summary:
      "Community-led Marathi–English business directory and registration platform with private review workflows and bilingual AI assistance.",
    stack: ["Next.js", "TypeScript", "Prisma", "PostgreSQL"],
  },
  {
    slug: "agri-connect",
    title: "AgriConnect",
    summary:
      "Agricultural marketplace with my merged upstream contributions: organisation roles and permissions, checkout validation and admin workflows.",
    stack: ["React", "TypeScript", "Express", "PostgreSQL"],
  },
  {
    slug: "zoom-clone",
    title: "Apna Video Call",
    summary:
      "Video meetings with WebRTC, screen sharing and room-scoped Socket.IO signaling, backed by PostgreSQL state and integration tests.",
    stack: ["React", "Node.js", "WebRTC", "Socket.IO"],
    image: {
      src: "/evidence/zoom-clone-live.jpg",
      alt: "Apna Video Call landing page with a four-person meeting preview and options to start or join a guest meeting",
      width: 800,
      height: 450,
    },
  },
  {
    slug: "news-automation",
    title: "Informa AI",
    summary:
      "Python and FastAPI app for browsing tech news from RSS, with personalised OpenAI digests, HTML export and email delivery.",
    stack: ["Python", "FastAPI", "OpenAI", "RSS"],
  },
];
