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

exports.handler = async function (event) {
  if (event.httpMethod === "OPTIONS") {
    return jsonResponse(200, { ok: true });
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return jsonResponse(500, {
      status: false,
      message: "PAYSTACK_SECRET_KEY is not configured in server environment."
    });
  }

  const authHeader = {
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json"
  };

  try {
    if (event.httpMethod === "GET") {
      const reference = event.queryStringParameters && event.queryStringParameters.reference;
      if (!reference) {
        return jsonResponse(400, {
          status: false,
          message: "Missing transaction reference."
        });
      }

      const verifyRes = await fetch(
        `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: "GET",
          headers: authHeader
        }
      );
      const verifyData = await verifyRes.json();

      return jsonResponse(verifyRes.status, {
        status: Boolean(verifyData.status),
        message: verifyData.message,
        data: verifyData.data || null
      });
    }

    if (event.httpMethod === "POST") {
      const body = event.body ? JSON.parse(event.body) : {};
      const action = body.action || "charge";

      if (action === "verify") {
        if (!body.reference) {
          return jsonResponse(400, {
            status: false,
            message: "Missing reference for verification."
          });
        }

        const verifyRes = await fetch(
          `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(body.reference)}`,
          {
            method: "GET",
            headers: authHeader
          }
        );
        const verifyData = await verifyRes.json();

        return jsonResponse(verifyRes.status, {
          status: Boolean(verifyData.status),
          message: verifyData.message,
          data: verifyData.data || null
        });
      }

      const amountGhs = Number(body.amount_ghs ?? body.amount);
      if (!Number.isFinite(amountGhs) || amountGhs <= 0) {
        return jsonResponse(400, {
          status: false,
          message: "Invalid GHS amount."
        });
      }

      const amountPesewas = Math.round(amountGhs * 100);
      const email = body.email || "stevengyasi8@gmail.com";
      const phone = normalizeGhanaPhone(body.phone || "0534698964");
      const provider = body.provider || "mtn";

      const chargePayload = {
        email,
        amount: String(amountPesewas),
        currency: "GHS",
        mobile_money: {
          phone,
          provider
        },
        metadata: {
          app: "MarchéLocal",
          city: "Kumasi",
          country: "GH",
          amount_ghs: amountGhs
        }
      };

      const chargeRes = await fetch(`${PAYSTACK_BASE_URL}/charge`, {
        method: "POST",
        headers: authHeader,
        body: JSON.stringify(chargePayload)
      });
      const chargeData = await chargeRes.json();

      return jsonResponse(chargeRes.status, {
        status: Boolean(chargeData.status),
        message: chargeData.message,
        data: chargeData.data || null
      });
    }

    return jsonResponse(405, {
      status: false,
      message: "Method not allowed."
    });
  } catch (err) {
    return jsonResponse(500, {
      status: false,
      message: "Server error while communicating with Paystack.",
      error: err.message
    });
  }
};
