import type { ComponentProps } from 'react';
import ContractOptions from '@/components/ContractOptions';
import FileUpload from '@/components/FileUpload';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { SmartMeterData } from '@/types/energy-data';

interface TariffSectionProps extends ComponentProps<typeof ContractOptions> {
  timeZone: string;
  onSmartMeterDataLoaded: (data: SmartMeterData[]) => void;
}

/** Tariffs and smart meter data; loaded after the chart. */
const TariffSection = ({ timeZone, onSmartMeterDataLoaded, ...contractOptions }: TariffSectionProps) => (
  <Tabs defaultValue="contracts">
    <TabsList>
      <TabsTrigger className="text-primary" value="contracts">Preisoptionen</TabsTrigger>
      <TabsTrigger className="text-primary" value="upload">Smart Meter Daten</TabsTrigger>
    </TabsList>
    <TabsContent value="contracts">
      <ContractOptions {...contractOptions} />
    </TabsContent>
    <TabsContent value="upload">
      <div className="p-4">
        <div className="bg-muted rounded-lg p-4 mb-6 text-center">
          <h3 className="text-lg font-medium mb-2">Smart Meter Daten Upload</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Diese Funktion wird auf Anfrage implementiert
          </p>
          {/* Demo Mode Button - Hidden for now as per instructions */}
          {/* 
          <Button onClick={handleLoadDemoData} variant="outline" size="sm">
            Demo-Daten laden
          </Button>
          */}
        </div>
        <div inert className="opacity-50 pointer-events-none">
          <h3 className="text-lg font-medium mb-4">Smart Meter Daten hochladen</h3>
          <p className="text-sm text-muted-foreground mb-6">
            Laden Sie Ihre Smart Meter Daten hoch, um Ihren tatsächlichen Verbrauch zu 
            analysieren und optimale Tarife zu finden.
          </p>
          <FileUpload onFileLoaded={onSmartMeterDataLoaded} timeZone={timeZone} />
        </div>
      </div>
    </TabsContent>
  </Tabs>
);

export default TariffSection;
