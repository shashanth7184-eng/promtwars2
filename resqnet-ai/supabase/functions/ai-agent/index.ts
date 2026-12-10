const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const AGENTS = [
  "disaster",
  "supply",
  "fleet",
  "route",
  "relief",
  "coordinator",
];

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function ruleBasedFallback(agent, input, reason) {
  const base = {
    agent,
    llm_used: false,
    fallback: true,
    fallback_reason: reason,
    source: "RULE-BASED FALLBACK",
  };
  switch (agent) {
    case "disaster": {
      const sev = Math.max(1, Math.min(10, Number(input?.severity ?? 5) || 5));
      return {
        ...base,
        output: {
          disaster_classification: input?.disaster_type || "Unknown",
          severity_score_1_to_10: sev,
          affected_population_estimate: Number(input?.population_affected ?? 0),
          priority_level: sev >= 8 ? "CRITICAL" : sev >= 6 ? "HIGH" : sev >= 4 ? "MEDIUM" : "LOW",
          note: "Estimate from operator-supplied fields. NOT a verified fact.",
        },
      };
    }
    case "supply": {
      const required = Number(input?.required ?? 0);
      const available = Number(input?.available ?? 0);
      return {
        ...base,
        output: {
          required,
          available,
          shortage: Math.max(0, required - available),
          note: "Shortage = max(0, required - available). Allocations never exceed available stock.",
        },
      };
    }
    case "fleet":
      return {
        ...base,
        output: {
          note: "Server-side fallback cannot rank vehicles without inventory/mission context; use coordinate-mission for a full fleet assessment.",
          vehicles_considered: Array.isArray(input?.vehicles) ? input.vehicles.length : 0,
        },
      };
    case "route":
      return {
        ...base,
        output: {
          label: "CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION",
          road_safety_verified: false,
          note: "No verified live traffic/road data in fallback mode. Never treat a candidate route as confirmed safe.",
        },
      };
    case "relief":
      return {
        ...base,
        output: {
          note: "Fallback validates urgency ordering only; run coordinate-mission for stock-matched prioritisation.",
          orders_considered: Array.isArray(input?.orders) ? input.orders.length : 0,
        },
      };
    case "coordinator":
    default:
      return {
        ...base,
        output: {
          mission_proposed: false,
          note: "Fallback does not create missions. Use coordinate-mission Edge Function, which runs deterministic agents and saves logs.",
        },
      };
  }
}

async function callGemini(agent, input, apiKey) {
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-2.0-flash";
  const prompt = `You are the ${agent} agent in RESQNET AI, an emergency relief coordination system. `
    + `Given this JSON input, respond with ONLY a JSON object (no markdown) containing your structured analysis. `
    + `Never invent verified facts; label estimates as estimates. Input: ${JSON.stringify(input)}`;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini responded ${res.status}`);
  const j = await res.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return JSON.parse(text);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed. Use POST with {agent, input}." });
  if (!req.headers.get("Authorization")) {
    return json(401, { error: "Missing Authorization header. Sign in first." });
  }

  let body;
  try {
    body = await req.json();
  } catch (err) {
    return json(400, { error: `Invalid JSON body: ${err.message}` });
  }
  const agent = String(body.agent || "");
  if (!AGENTS.includes(agent)) {
    return json(400, { error: `Unknown agent "${agent}". Valid: ${AGENTS.join(", ")}.` });
  }
  const input = body.input ?? {};

  const apiKey = Deno.env.get("GEMINI_API_KEY") || "";
  if (!apiKey) {
    return json(200, ruleBasedFallback(agent, input, "GEMINI_API_KEY secret is not configured on this Supabase project."));
  }
  try {
    const output = await callGemini(agent, input, apiKey);
    return json(200, {
      agent,
      llm_used: true,
      fallback: false,
      source: "AI GENERATED (Gemini via Edge Function)",
      output,
    });
  } catch (err) {
    console.error("ai-agent: Gemini call failed, using rule-based fallback.", err);
    return json(200, ruleBasedFallback(agent, input, `Gemini unavailable: ${err.message}`));
  }
});
