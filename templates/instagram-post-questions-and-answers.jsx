<Frame name="Questions and answers" w={1080} h={1080} flex="col" p={48} gap={24} bg="#0F4C5C">
  <Frame name="Session ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Frame name="Topic" w="fill" h="fill" flex="row" items="center" p={36} gap={32} rounded={28} bg="#145C6E">
      <Ellipse name="Host photo?" w={172} h={172} bg={linearGradient([['#B2EBF2', 0], ['#4DD0E1', 0.55], ['#00838F', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
      <Frame name="Intro" w="fill" h="hug" flex="col" gap={12}>
        <Text name="Session title" w="fill" size={60} font="Titillium Web" weight={700} lineHeight="104%" color="#FFFFFF">Live Q&amp;A: Everyday Gut Health</Text>
        <Text name="Host name" w="fill" size={28} font="DM Sans" weight={700} color="#CCFBF1">With Dr. Priya Nair, Registered Dietitian</Text>
        <Text name="Session time" w="fill" size={24} font="DM Sans" weight={500} color="#FFFFFF">Thu, Nov 11 · 7:30 pm GMT · Free on Instagram Live</Text>
      </Frame>
    </Frame>
    <Frame name="Cards" w="fill" h="fill" flex="col" gap={20} justify="center">
      <Frame name="How to ask" w="fill" h="hug" flex="col" p={34} gap={10} rounded={24} bg="#FFFFFF">
        <Text name="Prompt label" w="fill" size={20} font="Titillium Web" weight={700} letterSpacing="8%" color="#0F4C5C">ASK YOUR QUESTION</Text>
        <Text name="Reply instructions" w="fill" size={32} font="DM Sans" weight={700} lineHeight="120%" color="#0B3945">Comment below or DM @priya-nair-rd before 6 pm</Text>
      </Frame>
      <Frame name="Sample question?" w="fill" h="hug" flex="col" p={30} gap={8} rounded={24} bg="#E0F2F1">
        <Text name="Sample label" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing="8%" color="#0F4C5C">FIRST QUESTION IN THE QUEUE</Text>
        <Text name="Sample text" w="fill" size={26} font="DM Sans" weight={500} lineHeight="130%" color="#0B3945">“Do fermented foods actually help, or are daily probiotics better?”</Text>
      </Frame>
      <Frame name="Live tag?" w="hug" h="hug" flex="row" px={24} py={10} rounded={999} bg="#FFDDD2">
        <Text name="Tag text" size={22} font="Titillium Web" weight={700} letterSpacing="6%" color="#5F1A1D">SUBMIT EARLY · REPLAY SAVED</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
