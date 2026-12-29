import "server-only";
import { randomUUID } from "node:crypto";
import { mysqlRun, mysqlTransaction, toSqlTime } from "@/shared/integrations/mysql/server";
import type { ServiceCenter, ServiceCenterInput } from "../model/types";

const COLUMNS = "id, name, province_code, city, address, phone, whatsapp, hours, maps_url, latitude, longitude, active";

// Rows in the shape that store.ts validates before use.
export async function listMysqlCenters(activeOnly: boolean): Promise<Record<string, unknown>[]> {
  const rows = await mysqlRun((db) => db.rows(`SELECT ${COLUMNS} FROM service_centers${activeOnly ? " WHERE active = 1" : ""}`));
  return rows.map((row) => ({ ...row, active: Boolean(Number(row.active)) }));
}

// Returns null when the location to update no longer exists.
export async function saveMysqlCenter(input: ServiceCenterInput): Promise<ServiceCenter | null> {
  const center: ServiceCenter = { ...input, id: input.id?.toLowerCase() ?? randomUUID() };
  const now = toSqlTime(new Date().toISOString());
  const values = [center.name, center.provinceCode, center.city, center.address, center.phone, center.whatsapp, center.hours, center.mapsUrl, center.latitude, center.longitude, center.active ? 1 : 0, now];
  return mysqlTransaction(async (db) => {
    if (!input.id) {
      await db.write(`INSERT INTO service_centers (name, province_code, city, address, phone, whatsapp, hours, maps_url, latitude, longitude, active, updated_at, created_at, id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...values, now, center.id]);
      return center;
    }
    const [existing] = await db.rows("SELECT id FROM service_centers WHERE id = ? FOR UPDATE", [center.id]);
    if (!existing) return null;
    await db.write(`UPDATE service_centers SET name = ?, province_code = ?, city = ?, address = ?, phone = ?, whatsapp = ?, hours = ?, maps_url = ?,
      latitude = ?, longitude = ?, active = ?, updated_at = ? WHERE id = ?`, [...values, center.id]);
    return center;
  });
}

export async function deleteMysqlCenter(id: string) {
  await mysqlRun((db) => db.write("DELETE FROM service_centers WHERE id = ?", [id.toLowerCase()]));
}
