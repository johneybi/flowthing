import HomeAssistantScreen from './screens/HomeAssistant/HomeAssistantScreen.jsx';
import { createHomeAssistantSession } from './connections/home-assistant/index.js';

export default function ConnectedApp() {
  return <HomeAssistantScreen createSession={createHomeAssistantSession} />;
}
