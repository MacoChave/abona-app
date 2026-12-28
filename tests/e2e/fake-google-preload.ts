// Se carga antes que el servidor de las pruebas, para que nada llegue a Google.
import { installFakeGoogle } from "../helpers/fake-google.ts";

installFakeGoogle();
