// Se carga antes que el servidor de las pruebas, para que nada llegue a Google.
import { installFakeGoogle, type FakeGoogle } from "../helpers/fake-google.ts";

const google: FakeGoogle = installFakeGoogle();
google.grantsAfterMiss = true;
google.addFolder({ id: "carpeta-de-la-cena", granted: false });
