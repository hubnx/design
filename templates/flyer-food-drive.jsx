<Frame name="Food drive" w={816} h={1056} flex="col" bg="#FFD34E">
  <Frame name="Collection ⇄" w="fill" h="fill" flex="col">
    <Frame name="Pantry" w="fill" h="fill" flex="col" justify="center" items="center" px={32} py={24} gap={22} bg="#00483B">
      <Text name="Host" w="fill" textAlign="center" size={26} font="Lora" weight={600} color="#FFF8DF">South End Pantry</Text>
      <Text name="Event" w="fill" textAlign="center" size={174} lineHeight="95%" font="Bebas Neue" weight={400} color="#FFD34E">Food Drive</Text>
      <Frame name="Produce decoration?" w="fill" h="hug" flex="row" items="center" justify="center" gap={24}>
        <Rectangle name="Left line" w="fill" h={4} bg="#FFF8DF" />
        <Vector name="Tomato" w={130} h={112} bg="#FF7454" fillRule="evenodd" d="M64 25C104 8 130 34 130 62C130 100 96 117 64 109C29 117 0 95 0 62C0 29 32 12 64 25Z M59 33L31 32L51 43L38 57L64 48L87 60L78 44L102 35L70 34L66 26Z M60 25L78 0L85 6L69 25Z" />
        <Rectangle name="Right line" w="fill" h={4} bg="#FFF8DF" />
      </Frame>
      <Text name="Appeal?" w="fill" textAlign="center" size={28} font="Lora" weight={500} color="#FFF8DF">Help stock our shelves for spring.</Text>
    </Frame>
    <Frame name="Donations" w="fill" h="hug" flex="col" justify="center" gap={26} px={48} py={38}>
      <Frame name="Shopping list" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Request" w="fill" size={56} lineHeight="105%" font="Bebas Neue" weight={400} color="#00483B">What to bring</Text>
        <Text name="Groceries" w="fill" size={28} font="Lora" weight={500} color="#183B30">Unopened bags of rice, boxes of pasta or cans of beans. One item is plenty.</Text>
      </Frame>
      <Frame name="Drop off" w="fill" h="hug" flex="col" gap={6}>
        <Text name="When" w="fill" size={56} lineHeight="105%" font="Bebas Neue" weight={400} color="#00483B">Mar 13 · 10 am to 2 pm</Text>
        <Text name="Where" w="fill" size={28} font="Lora" weight={500} color="#183B30">Drop off at Hill Library, 24 Elm St.</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
