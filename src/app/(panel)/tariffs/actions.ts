"use server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, num, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

const schema = z.object({
  name_uz: z.string().min(2), name_ru: z.string().min(2),
  type: z.enum(["one_time", "every_other_day", "daily", "premium", "individual"]),
  price: z.number().int().min(0), duration_days: z.number().int().min(1).max(366),
  max_bags: z.number().int().min(1), max_weight_kg: z.number().min(0),
  rules_uz: z.string().nullable(), rules_ru: z.string().nullable(), is_active: z.boolean(), sort_order: z.number().int(),
});

function parse(fd: FormData) {
  return schema.parse({
    name_uz: str(fd, "name_uz"), name_ru: str(fd, "name_ru"), type: str(fd, "type"), price: num(fd, "price"),
    duration_days: num(fd, "duration_days"), max_bags: num(fd, "max_bags"), max_weight_kg: num(fd, "max_weight_kg"),
    rules_uz: opt(fd, "rules_uz"), rules_ru: opt(fd, "rules_ru"), is_active: fd.get("is_active") === "on", sort_order: num(fd, "sort_order"),
  });
}

export async function saveTariff(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const sb = await createClient();
    const id = str(fd, "id");
    const data = parse(fd);
    check(id ? await sb.from("tariffs").update(data).eq("id", id) : await sb.from("tariffs").insert(data));
  });
}
