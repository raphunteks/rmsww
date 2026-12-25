import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { PERIOD_LABELS, type PeriodKey } from "./period";

/** Plain GET form: works without JavaScript and keeps the URL shareable. */
export function PeriodPicker({
  period, from, to, staff, staffOptions, keys = ["today", "week", "month", "30d", "90d", "custom"],
}: {
  period: PeriodKey;
  from: string;
  to: string;
  staff?: string;
  staffOptions?: { id: string; name: string }[];
  keys?: PeriodKey[];
}) {
  return (
    <form className="flex flex-wrap items-end gap-3">
      <div className="grid w-48 gap-1.5">
        <Label htmlFor="period">Periode</Label>
        <NativeSelect id="period" name="period" defaultValue={period}>
          {keys.map((k) => (
            <option key={k} value={k}>{PERIOD_LABELS[k]}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid w-40 gap-1.5">
        <Label htmlFor="from">Dari (khusus)</Label>
        <Input id="from" name="from" type="date" defaultValue={from} />
      </div>
      <div className="grid w-40 gap-1.5">
        <Label htmlFor="to">Sampai (khusus)</Label>
        <Input id="to" name="to" type="date" defaultValue={to} />
      </div>
      {staffOptions && (
        <div className="grid w-52 gap-1.5">
          <Label htmlFor="staff">Staff</Label>
          <NativeSelect id="staff" name="staff" defaultValue={staff ?? ""}>
            <option value="">Semua staff</option>
            {staffOptions.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </NativeSelect>
        </div>
      )}
      <Button type="submit" variant="secondary">Tampilkan</Button>
    </form>
  );
}
