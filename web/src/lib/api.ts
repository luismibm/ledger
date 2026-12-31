import { createClient } from "@/lib/supabase/client";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function accessToken() {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new ApiError(401, "Inicia sesión");
  }
  return token;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, { ...init, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(response.status, payload.error ?? "Error de la API");
  }
  return payload as T;
}

export type Book = {
  id: string;
  name: string;
  base_currency: string;
  fiscal_country: string;
  role: "owner" | "member" | "viewer";
};

export type Account = {
  id: string;
  institution_id?: string | null;
  parent_id: string | null;
  root_type: string;
  name: string;
  currency: string | null;
  depth: number;
  is_active: boolean;
};

export type JournalPosting = {
  id?: string;
  account_id: string;
  amount_minor: number;
  currency: string;
  line_order?: number;
};

export type Journal = {
  id: string;
  tx_date: string;
  status: "pending" | "posted" | "reconciled";
  description: string;
  postings: JournalPosting[];
};

export type Balance = {
  account_id: string;
  name: string;
  root_type: string;
  balance_minor: number;
  rolled_balance_minor: number;
};

export type CashFlow = {
  income_minor: number;
  expense_minor: number;
  savings_investment_minor: number;
  surplus_minor: number;
};

export type Member = {
  user_id: string;
  email: string;
  display_name: string;
  role: "owner" | "member" | "viewer";
};

export type IndexaKey = {
  provider: "indexa";
  configured: boolean;
  prefix?: string;
  created_at?: string;
  rotated_at?: string | null;
};
