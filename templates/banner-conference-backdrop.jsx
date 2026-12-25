<Frame name="Conference backdrop" w={1920} h={1080} flex="col" p={64} gap={36} bg="#F4F1EA">
  <Frame name="Stage ⇄" w="fill" h="fill" flex="row" gap={52} items="center">
    <Rectangle name="Stage photo?" w="fill" h="fill" rounded={20} fills={[linearGradient([['#CBD5E1', 0], ['#64748B', 0.52], ['#1E293B', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Title block" w="fill" h="fill" flex="col" gap={22} justify="center">
      <Frame name="Date pill" w="hug" h="hug" px={22} py={10} rounded={8} bg="#B83214">
        <Text name="Dates and venue" size={26} font="Titillium Web" weight={700} letterSpacing="6%" color="#FFFDF9">OCT 15–16, 2027 · HELSINKI HALL</Text>
      </Frame>
      <Text name="Event name" w="fill" size={142} font="Bebas Neue" weight={400} lineHeight="90%" letterSpacing="2%" color="#121212">NORTHERN CITIES SUMMIT</Text>
      <Text name="Theme?" w="fill" size={30} font="Titillium Web" weight={400} lineHeight="135%" color="#334155">Timber housing, overnight rail and heat-resilient streets across the Nordic region.</Text>
    </Frame>
  </Frame>
  <Rectangle name="Stage accent?" w="fill" h={10} bg="#B83214" />
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" px={36} py={24} gap={28} rounded={16} bg="#1E293B">
    <Text name="Admission" size={26} font="Titillium Web" weight={700} color="#FFFDF9">Passes from €180 · Student €65</Text>
    <Text name="Registration" size={26} font="Titillium Web" weight={700} color="#FDE68A">northerncities.example</Text>
    <Text name="Caption note?" size={22} font="Titillium Web" weight={400} color="#E2E8F0">EN &amp; FI live captions</Text>
  </Frame>
</Frame>
