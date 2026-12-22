<Frame name="Tea party invitation" w={480} h={672} flex="col" p={16} bg="#632744">
  <Frame name="Garden ⇄" w="fill" h="fill" flex="col" gap={18} p={24} rounded={34} bg="#FFF4DC">
    <Frame name="Tea tray" w="fill" h="fill" flex="row" gap={20} items="center">
      <Rectangle name="Garden photo?" w="fill" h="fill" minH={64} rounded={150} fills={[linearGradient([['#A9C497', 0], ['#F4DCAD', 0.5], ['#EEA5AC', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
      <Frame name="Cup decoration?" w="hug" h="hug" flex="col" items="center" gap={7}>
        <Vector name="Steam" w={42} h={38} bg="#A43853" d="M8 0Q13 10 6 18T5 38Q-5 29 3 16T8 0Z M23 0Q28 10 21 18T20 38Q10 29 18 16T23 0Z M38 0Q43 10 36 18T35 38Q25 29 33 16T38 0Z" />
        <Vector name="Teacup" w={100} h={60} bg="#A43853" fillRule="evenodd" d="M2 0H80V6C107 -2 108 37 69 36Q62 46 51 48H31Q2 40 2 0Z M79 13Q78 22 73 30C93 29 102 6 79 13Z M0 52H82L72 60H10Z" />
      </Frame>
    </Frame>
    <Frame name="At the table" w="fill" h="hug" flex="col" gap={15} justify="center">
      <Frame name="Invitation" w="fill" h="hug" flex="col" gap={3}>
        <Text name="Event" w="fill" font="Caveat" size={54} weight={700} lineHeight="115%" color="#94284C">Garden tea party</Text>
        <Text name="Tagline?" w="fill" font="Lora" italic size={17} color="#632744">Join me for scones and strawberry jam.</Text>
      </Frame>
      <Frame name="Tea at June’s" w="fill" h="hug" flex="col" gap={5}>
        <Text name="Date and time" w="fill" font="Lora" size={21} weight={700} color="#632744">Saturday, June 5 at 3 pm</Text>
        <Text name="Address" w="fill" font="Lora" size={17} color="#632744">16 Primrose Lane, Richmond</Text>
      </Frame>
      <Text name="RSVP" w="fill" font="Lora" size={15} weight={600} color="#94284C">Reply to June by May 29 · (804) 555-0112</Text>
    </Frame>
  </Frame>
</Frame>
