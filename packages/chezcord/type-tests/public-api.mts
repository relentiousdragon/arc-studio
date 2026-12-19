import {
  ActionRowBuilder,
  ButtonBuilder,
  CollapsibleBuilder,
  CollapsibleItemBuilder,
  Client,
  EmbedBuilder,
  GatewayEventCatalog,
  GatewayIntents,
  MenuActionItemBuilder,
  MessageFlags,
  OverflowMenuBuilder,
  RESTClient,
  type GatewayDispatchPayloadMap,
  type GatewayEventName,
  type RequestOptions
} from 'chezcord';
import { ActionRowBuilder as BuilderEntry } from 'chezcord/builders';
import { CollapsibleBuilder as CollapsibleBuilderEntry, MenuActionItemBuilder as MenuActionItemEntry } from 'chezcord/builders';
import { GatewayIntentCatalog } from 'chezcord/gateway-events';
import { API_VERSION } from 'chezcord/constants';

const client = new Client({ intents: GatewayIntents.GUILDS });
client.on('messageCreate', (message) => { const content: string = message.content || ''; void content; });
client.on('gatewayDispatch', (eventName, payload) => {
  const typedEvent: GatewayEventName = eventName;
  const message: GatewayDispatchPayloadMap['MESSAGE_CREATE'] | unknown = payload;
  void typedEvent;
  void message;
});

const embed = new EmbedBuilder().setTitle('Hello').addField('Status', 'Ready').toJSON();
const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ok').setLabel('OK').setStyle(1)).toJSON();
const componentsV2Row = new ActionRowBuilder().addComponents(new OverflowMenuBuilder().addGroup({
  components: [new MenuActionItemBuilder({ label: 'Open', custom_id: 'open' }), new MenuActionItemEntry({ label: 'External', url: 'https://example.test', style: 3 })]
})).toJSON();
const collapsible = new CollapsibleBuilder([
  new CollapsibleItemBuilder({ label: 'Details' }).addComponents({ type: 10, content: 'More' })
]).toJSON();
const secondaryRow = new BuilderEntry();
const rest = new RESTClient({ token: 'token' });
const requestOptions: RequestOptions = { signal: new AbortController().signal, timeoutMs: 5000, retry: true };
void rest.request('GET', '/users/@me', requestOptions);
void GatewayEventCatalog.MESSAGE_CREATE;
void GatewayIntentCatalog.GUILDS;
void API_VERSION;
void embed;
void row;
void componentsV2Row;
void collapsible;
void new CollapsibleBuilderEntry();
void MessageFlags.IS_COMPONENTS_V2;
void secondaryRow;
