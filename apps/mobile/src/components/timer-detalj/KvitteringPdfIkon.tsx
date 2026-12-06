import { Pressable, Text } from "react-native";
import { FileText } from "lucide-react-native";
import { aapneKvitteringPdf } from "../../services/kvitteringPdf";

/** PDF-kvittering i timeføringen: PDF-ikon som åpner fila (lokal eller signert URL). */
export function KvitteringPdfIkon({
  uri,
  className,
  tilgjengelighetsnavn,
}: {
  uri: string | undefined;
  className: string;
  tilgjengelighetsnavn: string;
}) {
  return (
    <Pressable
      onPress={() => {
        if (uri) void aapneKvitteringPdf(uri);
      }}
      disabled={!uri}
      accessibilityRole="button"
      accessibilityLabel={tilgjengelighetsnavn}
      className={`${className} items-center justify-center rounded-lg bg-red-50`}
    >
      <FileText size={24} color="#b91c1c" />
      <Text className="text-[10px] font-semibold text-red-700">PDF</Text>
    </Pressable>
  );
}
