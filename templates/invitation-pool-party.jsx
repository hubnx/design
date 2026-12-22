<Frame name="Pool party invitation" w={480} h={672} flex="col" bg="#ACF4ED">
  <Frame name="Poolside ⇄" w="fill" h="fill" flex="col" p={22} gap={18}>
    <Frame name="Deep end" w="fill" h="fill" flex="col" gap={12} justify="center">
      <Text name="Event" w="fill" textAlign="center" font="Poppins" size={70} weight={900} italic lineHeight="120%" color="#113990">Pool party!</Text>
      <Rectangle name="Pool photo?" w="fill" h="fill" minH={60} roundedTL={110} roundedBR={110} fills={[linearGradient([['#FFF1A0', 0], ['#62DAE9', 0.46], ['#3183D7', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
    </Frame>
    <Frame name="Swim pass" w="fill" h="hug" flex="col" gap={14} justify="center">
      <Frame name="Session" w="fill" h="hug" flex="row" items="center" gap={12}>
        <Frame name="Day" w="fill" h="hug" flex="col" py={12} rounded={40} bg="#FFE65A">
          <Text name="Date" w="fill" textAlign="center" font="Space Grotesk" size={22} weight={700} color="#11295A">Sat, July 17</Text>
        </Frame>
        <Frame name="Hours" w="fill" h="hug" flex="col" py={12} rounded={40} bg="#113990">
          <Text name="Time" w="fill" textAlign="center" font="Space Grotesk" size={22} weight={700} color="#FFFFFF">2–6 pm</Text>
        </Frame>
      </Frame>
      <Frame name="Backyard" w="fill" h="hug" flex="col" gap={4}>
        <Text name="Address" w="fill" textAlign="center" font="Space Grotesk" size={20} weight={700} color="#11295A">73 Coral Drive, Tempe</Text>
        <Text name="Tagline?" w="fill" textAlign="center" font="Space Grotesk" size={17} color="#11295A">You bring a towel. We’ll bring the popsicles.</Text>
      </Frame>
      <Text name="RSVP" w="fill" textAlign="center" font="Space Grotesk" size={16} weight={700} color="#113990">Text Cam by July 10 · (480) 555-0143</Text>
    </Frame>
  </Frame>
</Frame>
