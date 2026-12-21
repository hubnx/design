<Frame name="Money tips" w={1280} h={720} flex="col" p={48} bg="#D6F7DA">
  <Frame name="Savings plan ⇄" w="fill" h="fill" flex="row" items="center" gap={32}>
    <Frame name="Savings goal" w="fill" h="fill" flex="col" justify="center" gap={20}>
      <Text name="Headline" w="fill" font="Lora" weight={600} size={86} lineHeight="110%" color="#103B32">How I saved</Text>
      <Text name="Amount" font="Poppins" weight={800} size={176} letterSpacing="-4%" lineHeight="110%" color="#103B32">$1,000</Text>
      <Frame name="Time label" w="hug" h="hug" flex="row" px={28} py={12} rounded={20} bg="#103B32">
        <Text name="Time span" font="Poppins" weight={700} size={60} letterSpacing="-3%" color="#F0FF9C">in 10 weeks</Text>
      </Frame>
    </Frame>
    <Frame name="Savings chart decoration?" w="hug" h="hug" flex="row" gap={12} items="end" justify="center">
      {[40, 80, 120, 160, 200, 240, 280, 320, 360, 400].map(height => <Rectangle name="Week" w={44} h={height} rounded={999} bg={height === 400 ? '#10745B' : '#62CE91'} />)}
    </Frame>
  </Frame>
</Frame>
