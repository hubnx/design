<Frame name="Open mic night poster" w={1056} h={1632} flex="col" p={60} gap={30} bg="#1E1826">
  <Frame name="Venue header" w="fill" h="hug" flex="row" justify="between" items="center" gap={20}>
    <Text name="Host" size={24} font="Space Grotesk" weight={700} letterSpacing={2} color="#F4B942">THE COPPER KETTLE CAFÉ</Text>
    <Frame name="Cover pill" w="hug" h="hug" flex="row" items="center" justify="center" px={22} py={10} rounded={999} bg="#A7F3D0">
      <Text name="Price" size={20} font="Space Grotesk" weight={700} color="#1E1826">Free to perform · $5 cover</Text>
    </Frame>
  </Frame>
  <Frame name="Showcase ⇄" w="fill" h="fill" flex="col" gap={30} items="center" justify="center">
    <Rectangle name="Spotlight photo?" w="fill" h="fill" rounded={240} fills={[radialGradient([['#F4B942', 0], ['#C2410C', 0.52], ['#2B2236', 1]])]} />
    <Frame name="Title block" w="fill" h="hug" flex="col" gap={12} items="center" justify="center">
      <Text name="Event name" w="fill" textAlign="center" size={100} font="Space Grotesk" weight={700} lineHeight="94%" color="#FAF3E3">OPEN MIC NIGHT</Text>
      <Text name="Tagline?" w="fill" textAlign="center" size={44} font="Caveat" weight={700} color="#F4B942">Acoustic songs, poetry, comedy &amp; spoken word</Text>
    </Frame>
  </Frame>
  <Frame name="Schedule ⇄" w="fill" h="hug" flex="row" gap={22}>
    <Frame name="When card" w="fill" h="hug" flex="col" p={26} gap={8} rounded={20} bg="#2B2236">
      <Text name="Day" w="fill" size={18} font="Space Grotesk" weight={700} letterSpacing={2} color="#F4B942">EVERY THURSDAY</Text>
      <Text name="Date" w="fill" size={30} font="Lora" weight={700} color="#FAF3E3">Next show: May 6</Text>
      <Text name="Time" w="fill" size={22} font="Lora" weight={400} color="#DDD2E8">Sign-up 6:30 pm · Stage 7:00 pm</Text>
    </Frame>
    <Frame name="Where card" w="fill" h="hug" flex="col" p={26} gap={8} rounded={20} bg="#2B2236">
      <Text name="Where label" w="fill" size={18} font="Space Grotesk" weight={700} letterSpacing={2} color="#F4B942">WHERE &amp; SIGN-UP</Text>
      <Text name="Address" w="fill" size={30} font="Lora" weight={700} color="#FAF3E3">184 Pine Ave, Tacoma</Text>
      <Text name="Contact" w="fill" size={22} font="Lora" weight={400} color="#DDD2E8">copperkettlecafe.example/mic</Text>
    </Frame>
  </Frame>
  <Frame name="House rules" w="fill" h="hug" flex="row" justify="center" items="center" px={28} py={18} rounded={16} bg="#F4B942">
    <Text name="Format note" w="fill" textAlign="center" size={21} font="Space Grotesk" weight={700} color="#1E1826">Two songs or 8 minutes per act · House mic, PA &amp; acoustic guitar ready</Text>
  </Frame>
</Frame>
