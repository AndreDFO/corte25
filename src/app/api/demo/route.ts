import { promises as fs } from "fs";
import path from "path";
import { Job, jobDir, newJobId, saveJob } from "@/lib/jobs";
import { startJob } from "@/lib/engine";

// "Ver funcionando agora" (24/12): 64 visitas em 7 dias, 47 abriram /comecar e só 2 subiram clipes.
// Quem ainda não gravou nada vê o Corte25 editando 9 clipes de exemplo (uma chaleira) na hora.
// Não usa o teste grátis da pessoa, não pede WhatsApp e sai com marca d'água.
const SRC = path.join(process.cwd(), "assets", "demo", "chaleira");
const BLOCKS = { hooks: ["g1", "g2", "g3"], bodies: ["b1", "b2", "b3"], ctas: ["t1", "t2", "t3"] };
const VIDEOS = Number(process.env.DEMO_VIDEOS || 6); // poucos para sair rápido (~1 min)
const POR_IP_DIA = 2;
const TETO_DIA = Number(process.env.DEMO_LIMITE_DIA || 80);

const porIp = new Map<string, number>();
let dia = "";
let total = 0;

function libera(ip: string) {
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  if (hoje !== dia) {
    dia = hoje;
    total = 0;
    porIp.clear();
  }
  if (total >= TETO_DIA) return false;
  const n = porIp.get(ip) || 0;
  if (n >= POR_IP_DIA) return false;
  porIp.set(ip, n + 1);
  total++;
  return true;
}

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
  if (!libera(ip))
    return Response.json(
      { error: "Você já viu o exemplo hoje. Agora é a sua vez: grave os clipes do seu produto e faça o teste grátis." },
      { status: 429 },
    );
  try {
    const id = newJobId();
    const dir = jobDir(id);
    await fs.mkdir(path.join(dir, "inputs"), { recursive: true });
    const blocks = { hooks: [] as string[], bodies: [] as string[], ctas: [] as string[] };
    const prefix = { hooks: "gancho", bodies: "corpo", ctas: "cta" } as const;
    for (const k of Object.keys(BLOCKS) as (keyof typeof BLOCKS)[]) {
      for (const [i, f] of BLOCKS[k].entries()) {
        const name = `${prefix[k]}${i + 1}_${f}.mp4`;
        await fs.copyFile(path.join(SRC, `${f}.mp4`), path.join(dir, "inputs", name));
        blocks[k].push(name);
      }
    }
    await fs.copyFile(path.join(SRC, "musica.m4a"), path.join(dir, "inputs", "musica_exemplo.m4a"));
    const job: Job = {
      id,
      createdAt: new Date().toISOString(),
      product: "Exemplo: chaleira elétrica",
      productGiven: true,
      captions: true,
      transition: true,
      details: "Chaleira elétrica de inox, ferve a água rápido, desliga sozinha. Vídeos de exemplo do Corte25.",
      inputs: [...blocks.hooks, ...blocks.bodies, ...blocks.ctas],
      blocks,
      music: "musica_exemplo.m4a",
      plan: "free",
      count: VIDEOS,
      durationMode: "auto",
      status: "queued",
      message: "Na fila…",
      variations: [],
      ownerId: null,
      demo: true,
    };
    await saveJob(job);
    startJob(id);
    return Response.json({ id });
  } catch (err) {
    console.error("[demo]", err);
    return Response.json({ error: "Não deu para começar o exemplo agora. Tente de novo em instantes." }, { status: 500 });
  }
}
