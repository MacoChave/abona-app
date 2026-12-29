// Se carga antes que el servidor de las pruebas, para que nada llegue a Google.
import { installFakeGoogle, type FakeGoogle } from "../helpers/fake-google.ts";

const google: FakeGoogle = installFakeGoogle();
google.grantsAfterMiss = true;
// deposits.spec usa la primera carpeta; receipts.spec, la segunda.
for (const id of ["carpeta-de-la-cena", "carpeta-recibos"]) {
  google.addFolder({ id, granted: false });
}
