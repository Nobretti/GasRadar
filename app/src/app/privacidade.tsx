import { router } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';

// Privacy policy (RGPD), served at /privacidade on the website and opened from Filtros in the app.
// Keep it in step with the code: update it when a new third party (e.g. Sentry, a map tile
// provider) is added, and bump UPDATED.
const UPDATED = '15 de dezembro de 2026';
// Contact address for privacy requests: set EXPO_PUBLIC_CONTACT_EMAIL (Vercel + EAS) before launch.
const CONTACT = process.env.EXPO_PUBLIC_CONTACT_EMAIL || '';

// Text building blocks: heading, paragraph, bullet, link.
function H({ children }: { children: string }) {
  return <Text style={[styles.h, { color: useTheme().text }]}>{children}</Text>;
}
function P({ children }: { children: React.ReactNode }) {
  return <Text style={[styles.p, { color: useTheme().text }]}>{children}</Text>;
}
function B({ children }: { children: React.ReactNode }) {
  return (
    <Text style={[styles.li, { color: useTheme().text }]}>
      {'•  '}
      {children}
    </Text>
  );
}
function A({ url, children }: { url: string; children: string }) {
  return (
    <Text style={{ color: useTheme().primary, fontWeight: '600' }} onPress={() => Linking.openURL(url)} accessibilityRole="link">
      {children}
    </Text>
  );
}

export default function PrivacyScreen() {
  const t = useTheme();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const contact = CONTACT ? <A url={`mailto:${CONTACT}`}>{CONTACT}</A> : <Text>o email indicado na página da app na loja</Text>;

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.text }]}>Política de privacidade</Text>
        <Pressable onPress={close} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.done, { color: t.primary }]}>Fechar</Text>
        </Pressable>
      </View>
      <Text style={[styles.meta, { color: t.muted }]}>Última atualização: {UPDATED}</Text>

      <P>
        O GasRadar mostra os postos de combustível mais baratos e os postos de carregamento perto de si, em Portugal. Foi
        feito para funcionar com o mínimo de dados: não tem contas, não tem publicidade e não usa ferramentas de análise
        ou de rastreio.
      </P>

      <H>Responsável pelo tratamento</H>
      <P>O GasRadar é um projeto independente. Para qualquer questão sobre privacidade, contacte {contact}.</P>

      <H>Que dados usamos e para quê</H>
      <B>
        <Text style={styles.b}>Localização.</Text> Com a sua autorização, a app lê a posição do dispositivo para procurar
        postos perto de si. As coordenadas são enviadas ao nosso servidor em cada pesquisa, apenas para calcular os
        resultados. Não ficam associadas a nenhuma conta, não são guardadas na base de dados e não constam dos registos do
        servidor. Pode recusar ou retirar a autorização nas definições do dispositivo ou do navegador; nesse caso, pode
        pesquisar por morada.
      </B>
      <B>
        <Text style={styles.b}>Pesquisa de moradas.</Text> O texto que escreve na pesquisa, e uma posição aproximada para
        ordenar as sugestões, é enviado pelo nosso servidor ao serviço Photon (komoot). O seu endereço IP não é enviado a
        esse serviço.
      </B>
      <B>
        <Text style={styles.b}>Mapa.</Text> As imagens do mapa são descarregadas diretamente pelo seu dispositivo dos
        servidores do OpenStreetMap, que por isso recebem o seu endereço IP e a zona do mapa que está a ver. No Android, a
        biblioteca do mapa (Leaflet) é carregada a partir de unpkg.com.
      </B>
      <B>
        <Text style={styles.b}>Preferências.</Text> O combustível, as marcas, o raio e as restantes opções ficam guardados
        apenas no seu dispositivo (no navegador, em armazenamento local). Não usamos cookies.
      </B>
      <B>
        <Text style={styles.b}>Dados técnicos.</Text> Como qualquer serviço na internet, os fornecedores de alojamento
        recebem o endereço IP de cada pedido. Podem guardá-lo em registos técnicos por um período curto, para segurança e
        para limitar abusos.
      </B>
      <B>
        <Text style={styles.b}>Navegação.</Text> O botão &quot;Ir&quot; abre o Waze, o Google Maps ou o Apple Maps com o
        destino escolhido. A partir daí aplica-se a política de privacidade dessa aplicação.
      </B>

      <H>Fundamento legal</H>
      <P>
        Tratamos estes dados porque são necessários para prestar o serviço que pede (artigo 6.º, n.º 1, alínea b) do RGPD)
        e no nosso interesse legítimo em manter o serviço seguro e a funcionar (alínea f)). O acesso à localização depende
        sempre da autorização que dá no dispositivo.
      </P>

      <H>Quem recebe dados</H>
      <B>Railway — alojamento do servidor e da base de dados.</B>
      <B>Vercel — alojamento do site.</B>
      <B>OpenStreetMap Foundation — imagens do mapa.</B>
      <B>komoot (Photon) — pesquisa de moradas, sem o seu IP.</B>
      <P>
        Alguns destes fornecedores podem tratar dados fora da União Europeia, com as garantias previstas no RGPD (como as
        cláusulas contratuais-tipo da Comissão Europeia). Não vendemos nem partilhamos dados para publicidade.
      </P>

      <H>Durante quanto tempo</H>
      <P>
        A localização e as pesquisas não são guardadas pelo GasRadar. As preferências ficam no seu dispositivo até
        desinstalar a app ou limpar os dados do navegador.
      </P>

      <H>Os seus direitos</H>
      <P>
        Pode pedir acesso, retificação, apagamento, limitação ou oposição ao tratamento dos seus dados, contactando{' '}
        {contact}. Como não guardamos dados que o identifiquem, na maioria dos casos não teremos dados seus. Pode também
        apresentar reclamação à Comissão Nacional de Proteção de Dados (<A url="https://www.cnpd.pt">www.cnpd.pt</A>).
      </P>

      <H>Menores</H>
      <P>O GasRadar não se destina a menores de 13 anos e não recolhe intencionalmente dados de crianças.</P>

      <H>Aviso legal</H>
      <P>
        Os preços de combustível vêm da Direção-Geral de Energia e Geologia (DGEG), Preços dos Combustíveis Online. São
        comunicados pelos postos e podem não corresponder ao preço na bomba; junto a cada preço aparece a data e hora da
        última atualização. Os postos de carregamento vêm do Open Charge Map (CC BY 4.0) e o mapa do OpenStreetMap (©
        OpenStreetMap contributors). As marcas e logótipos pertencem aos respetivos proprietários; o GasRadar não é
        afiliado a nenhuma delas.
      </P>

      <H>Alterações</H>
      <P>Se esta política mudar, a nova versão é publicada nesta página com a data de atualização.</P>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 28, paddingBottom: 56, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { fontSize: 24, fontWeight: '800', flexShrink: 1 },
  done: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 12, marginBottom: 6 },
  h: { fontSize: 16, fontWeight: '800', marginTop: 14 },
  p: { fontSize: 14, lineHeight: 21 },
  li: { fontSize: 14, lineHeight: 21, paddingLeft: 4 },
  b: { fontWeight: '700' },
});
