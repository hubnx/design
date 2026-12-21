<Frame name="Game night invitation" w={480} h={672} flex="col" p={22} bg="#FAF6EB">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" gap={14}>
    <Frame name="Tabletop" w="fill" h="fill" flex="row" gap={12}>
      <Rectangle name="Game table photo?" w="fill" h="fill" rounded={14} stroke="#18181B" strokeWidth={2} fills={[linearGradient([['#F9D56E', 0], ['#F08A4B', 0.55], ['#C8431A', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
      <Frame name="Dice decoration?" w="hug" h="fill" flex="col" justify="center" items="center" gap={10} px={14} rounded={14} bg="#18181B">
        <Star name="Star" points={4} innerRadius={0.35} w={20} h={20} bg="#F4C430" />
        <Vector name="Die" w={42} h={42} fillRule="evenodd" bg="#FAF6EB" d="M8 0H34A8 8 0 0 1 42 8V34A8 8 0 0 1 34 42H8A8 8 0 0 1 0 34V8A8 8 0 0 1 8 0Z M12 9A4 4 0 1 0 12 17A4 4 0 1 0 12 9Z M30 9A4 4 0 1 0 30 17A4 4 0 1 0 30 9Z M21 17A4 4 0 1 0 21 25A4 4 0 1 0 21 17Z M12 25A4 4 0 1 0 12 33A4 4 0 1 0 12 25Z M30 25A4 4 0 1 0 30 33A4 4 0 1 0 30 25Z" />
        <Star name="Spark" points={4} innerRadius={0.35} w={16} h={16} bg="#F08A4B" />
      </Frame>
    </Frame>
    <Frame name="Game details" w="fill" h="hug" flex="col" gap={12} justify="center">
      <Frame name="Headline card" w="fill" h="hug" flex="col" p={16} gap={4} rounded={14} bg="#F4C430" stroke="#18181B" strokeWidth={2}>
        <Text name="Title" w="fill" size={54} font="Bebas Neue" weight={400} lineHeight="94%" color="#18181B">FRIDAY GAME NIGHT</Text>
        <Text name="Hosts" w="fill" size={14} font="Poppins" weight={700} color="#18181B">Hosted by Devon &amp; Priya</Text>
        <Text name="Tagline?" w="fill" size={12} font="Poppins" weight={500} color="#3F2E08">Catan, Codenames, Wingspan, and homemade nachos.</Text>
      </Frame>
      <Frame name="When and where" w="fill" h="hug" flex="row" gap={10}>
        <Frame name="When card" w="fill" h="hug" flex="col" p={12} gap={2} rounded={12} bg="#18181B">
          <Text name="Date" w="fill" size={14} font="Poppins" weight={700} color="#F4C430">Friday, Nov 13</Text>
          <Text name="Time" w="fill" size={13} font="Poppins" weight={500} color="#FAF6EB">7:00 – 11:30 pm</Text>
        </Frame>
        <Frame name="Where card" w="fill" h="hug" flex="col" p={12} gap={2} rounded={12} bg="#FFFFFF" stroke="#18181B" strokeWidth={2}>
          <Text name="Address" w="fill" size={13} font="Poppins" weight={700} color="#18181B">712 Cedar St, Apt 3C</Text>
          <Text name="City" w="fill" size={12} font="Poppins" weight={500} color="#4A4A52">Minneapolis</Text>
        </Frame>
      </Frame>
      <Frame name="RSVP strip" w="fill" h="hug" flex="row" justify="between" items="center" px={14} py={10} rounded={12} bg="#B53714" gap={8}>
        <Text name="RSVP" size={12} font="Poppins" weight={600} color="#FFFFFF">Text Devon by Nov 10 · (612) 555-0194</Text>
        <Text name="Bring note?" size={12} font="Poppins" weight={500} color="#FFF1E8">BYO game</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
