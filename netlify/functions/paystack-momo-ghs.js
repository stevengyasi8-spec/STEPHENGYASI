const PAYSTACK_BASE_URL = "https://api.paystack.co";

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    },
    body: JSON.stringify(payload)
  };
}

function normalizeGhanaPhone(rawPhone) {
  if (!rawPhone) return "";
  const digits = String(rawPhone).replace(/\D/g, "");
  if (digits.startsWith("233") && digits.length === 12) {
    return "0" + digits.slice(3);
  }
  return digits;
}

function mapProvider(provider) {
  const value = String(provider || "mtn").trim().toLowerCase();
  if (value === "mtn" || value === "mtn_gh") return "mtn";
  if (value === "telecel" || value === "vodafone" || value === "vod") return "vod";
  if (value === "airteltigo" || value === "tgo") return "tgo";
  return value;
}

function toPesewas(amountGhs) {
  const parsed = Number(amountGhs);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return Math.round(parsed * 100);
}

async function callPaystack(path, method, secretKey, body = null) {
  const options = {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json"
    }
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(`${PAYSTACK_BASE_URL}${path}`, options);
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

exports.handler = async function (event) {
  if (event.httpMethod === "OPTIONS") {
    return jsonResponse(200, { status: true, message: "OK" });
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return jsonResponse(500, {
      status: false,
      message: "PAYSTACK_SECRET_KEY est introuvable côté serveur."
    });
  }

  try {
    if (event.httpMethod === "GET") {
      const reference =
        event.queryStringParameters && event.queryStringParameters.reference
          ? String(event.queryStringParameters.reference).trim()
          : "";

      if (!reference) {
        return jsonResponse(400, {
          status: false,
          message: "Le paramètre 'reference' est requis pour vérifier la transaction."
        });
      }

      const verifyRes = await callPaystack(
        `/transaction/verify/${encodeURIComponent(reference)}`,
        "GET",
        secretKey
      );

      return jsonResponse(verifyRes.status, verifyRes.data);
    }

    if (event.httpMethod === "POST") {
      const body = event.body ? JSON.parse(event.body) : {};
      const amountPesewas = toPesewas(body.amount_ghs);
      const phone = normalizeGhanaPhone(body.phone || "0534698964");
      const provider = mapProvider(body.provider || "mtn");
      const email = String(body.email || "stevengyasi8@gmail.com").trim();

      if (!amountPesewas) {
        return jsonResponse(400, {
          status: false,
          message: "Le montant en GHS ('amount_ghs') doit être supérieur à 0."
        });
      }

      if (!/^0\d{9}$/.test(phone)) {
        return jsonResponse(400, {
          status: false,
          message: "Numéro Mobile Money ghanéen invalide (10 chiffres attendus, ex. : 0534698964)."
        });
      }

      const reference = `ML-GHS-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

      const chargePayload = {
        amount: amountPesewas,
        currency: "GHS",
        email,
        reference,
        mobile_money: {
          phone,
          provider
        },
        metadata: {
          app: "MarchéLocal",
          location: "Kumasi, Ghana",
          amount_ghs: Number(body.amount_ghs)
        }
      };

      const chargeRes = await callPaystack("/charge", "POST", secretKey, chargePayload);
      return jsonResponse(chargeRes.status, chargeRes.data);
    }

    return jsonResponse(405, {
      status: false,
      message: "Méthode HTTP non autorisée."
    });
  } catch (error) {
    return jsonResponse(500, {
      status: false,
      message: error.message || "Erreur interne de la fonction Paystack."
    });
  }
};
